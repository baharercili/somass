(function () {
  'use strict';
  const EPS = .005, copy = value => JSON.parse(JSON.stringify(value));
  function doorIn(plan, id) {
    const door = plan.openings.find(o => o.id === id && o.type === 'door');
    const wall = door && plan.walls.find(w => w.id === door.wallId);
    if (!door || !wall) throw Error('Kapı veya bağlı duvar bulunamadı.');
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
    if (!Number.isFinite(length) || length < door.width - EPS) throw Error('Kapı bu duvara sığmıyor.');
    return { door, wall, length };
  }
  function movementRange(plan, id) {
    const { door, length } = doorIn(plan, id);
    let min = 0, max = length - door.width;
    for (const other of plan.openings.filter(o => o.wallId === door.wallId && o.id !== id)) {
      if (other.offset + other.width <= door.offset + EPS) min = Math.max(min, other.offset + other.width);
      else if (other.offset >= door.offset + door.width - EPS) max = Math.min(max, other.offset - door.width);
      else throw Error('Kapı başka bir açıklıkla çakışıyor.');
    }
    for (const socket of (plan.installations?.sockets || []).filter(s => s.wallId === door.wallId)) {
      if (socket.offset <= door.offset + EPS) min = Math.max(min, socket.offset);
      else if (socket.offset >= door.offset + door.width - EPS) max = Math.min(max, socket.offset - door.width);
      else throw Error('Kapı bir prizle çakışıyor.');
    }
    if (min > max + EPS) throw Error('Kapının hareket edeceği boş aralık bulunamadı.');
    return { min, max };
  }
  function moveDoor(plan, id, requestedOffset, snapCm = 0) {
    if (!Number.isFinite(requestedOffset) || !Number.isFinite(snapCm) || snapCm < 0) throw Error('Kapı konumunu kontrol et.');
    const range = movementRange(plan, id), next = copy(plan);
    const snapped = snapCm > 0 ? Math.round(requestedOffset / snapCm) * snapCm : requestedOffset;
    next.openings.find(o => o.id === id).offset = Math.max(range.min, Math.min(range.max, snapped));
    return next;
  }
  function setDoorSide(plan, id, flip) {
    doorIn(plan, id); if (typeof flip !== 'boolean') throw Error('Açılma tarafını kontrol et.');
    const next = copy(plan), door = next.openings.find(o => o.id === id);
    door.flip = flip; door.swing = 'confirmed'; return next;
  }
  function setDoorHinge(plan, id, hingeSide) {
    const { door } = doorIn(plan, id);
    if (door.leafCount === 2 || !['start', 'end'].includes(hingeSide)) throw Error('Menteşe seçimi tek kanatlı kapılar içindir.');
    const next = copy(plan); next.openings.find(o => o.id === id).hingeSide = hingeSide; return next;
  }
  function doorTechnicalSettings(door, wallThicknessCm = 12) {
    if (!door || !Number.isFinite(door.width) || door.width <= 0) throw Error('Kapı ölçüsünü kontrol et.');
    const facade = door.wallId === 'giris-cephesi', source = door.technicalDrawing || {};
    const settings = {
      jambWidthCm: source.jambWidthCm === undefined ? (facade ? 2 : 4) : Number(source.jambWidthCm),
      trimWidthCm: source.trimWidthCm === undefined ? (facade ? 0 : 6) : Number(source.trimWidthCm),
      leafThicknessCm: source.leafThicknessCm === undefined ? (facade ? 1 : 4) : Number(source.leafThicknessCm),
      wallThicknessCm: Number(wallThicknessCm), confirmed: source.confirmed === true
    };
    if (!Number.isFinite(settings.jambWidthCm) || settings.jambWidthCm <= 0 || settings.jambWidthCm > 30 || !Number.isFinite(settings.trimWidthCm) || settings.trimWidthCm < 0 || settings.trimWidthCm > 30 || !Number.isFinite(settings.leafThicknessCm) || settings.leafThicknessCm < .2 || settings.leafThicknessCm > 20 || !Number.isFinite(settings.wallThicknessCm) || settings.wallThicknessCm < 1 || settings.wallThicknessCm > 100) throw Error('Kasa, pervaz ve kanat kalınlığı ölçülerini kontrol et.');
    return settings;
  }
  function validateDoorTechnicalDrawing(plan) {
    for (const door of (plan.openings || []).filter(item => item.type === 'door' && item.doorSystem !== 'open-passage')) {
      if (door.technicalDrawing !== undefined && (!door.technicalDrawing || typeof door.technicalDrawing !== 'object' || Array.isArray(door.technicalDrawing) || (door.technicalDrawing.confirmed !== undefined && typeof door.technicalDrawing.confirmed !== 'boolean'))) throw Error('Kapı teknik detay kaydı geçersiz.');
      doorTechnicalSettings(door, plan.spaceSettings?.wallThicknessCm || 12);
    }
    return plan;
  }
  function setDoorTechnicalDrawing(plan, id, values) {
    const { door } = doorIn(plan, id), next = copy(plan);
    const proposed = { ...door, technicalDrawing: {
      jambWidthCm: Number(String(values.jambWidthCm).replace(',', '.')),
      trimWidthCm: Number(String(values.trimWidthCm).replace(',', '.')),
      leafThicknessCm: Number(String(values.leafThicknessCm).replace(',', '.')),
      confirmed: values.confirmed === true
    } };
    doorTechnicalSettings(proposed, plan.spaceSettings?.wallThicknessCm || 12);
    next.openings.find(item => item.id === id).technicalDrawing = proposed.technicalDrawing;
    return validateDoorTechnicalDrawing(next);
  }
  const xml = value => String(value).replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[char]));
  function renderGlazingDoorSymbol(door, options = {}) {
    doorTechnicalSettings(door, options.wallThicknessCm || 12);
    const k = Number.isFinite(options.k) && options.k > 0 ? options.k : 1;
    const width = door.width, center = Number.isFinite(options.wallCenterOffsetCm) ? options.wallCenterOffsetCm : 0;
    const color = xml(options.color || '#839aa0'), paper = options.printing ? '#fff' : '#f2f3ed';
    const glass = options.printing ? '#fff' : '#e5f0f1', thickness = .8, f = door.flip ? -1 : 1;
    const measuredLeaves = door.leafCount === 2 && Array.isArray(door.leafWidthsCm) && door.leafWidthsCm.length === 2 && door.leafWidthsCm.every(value => Number.isFinite(value) && value > 0) && Math.abs(door.leafWidthsCm[0] + door.leafWidthsCm[1] - width) < .1;
    const spans = door.leafCount === 2 ? (measuredLeaves ? [...door.leafWidthsCm] : [width / 2, width / 2]) : [width];
    let svg = `<g class="door-technical-symbol glazing-door-symbol" data-door-system="glazing-module" data-technical-status="schematic">`;
    if (door.swing === 'unconfirmed') {
      let at = 0;
      for (const span of spans) { svg += `<rect class="door-leaf door-closed-leaf glass-door-leaf" x="${at}" y="${center-thickness/2}" width="${span}" height="${thickness}" fill="${glass}" stroke="${color}" stroke-width="${.7*k}"/>`; at += span; }
    } else {
      function openLeaf(span, hingeX, mirror) {
        const y = f > 0 ? 0 : -span, handleY = f * Math.max(1, span - 8);
        return `<g class="door-open-leaf" transform="translate(${hingeX} ${center})${mirror ? ' scale(-1 1)' : ''}"${door.leafCount === 2 && !measuredLeaves ? ' data-leaf-width="schematic"' : ''}><rect class="door-leaf glass-door-leaf" x="${-thickness/2}" y="${y}" width="${thickness}" height="${span}" fill="${glass}" stroke="${color}" stroke-width="${.75*k}"/><circle class="door-hinge glass-door-hinge" cx="0" cy="0" r="${.65*k}" fill="${paper}" stroke="${color}" stroke-width="${.6*k}"/><path class="door-handle" d="M${-2*k} ${handleY}H${2*k}" fill="none" stroke="${color}" stroke-width="${.8*k}"/><path class="door-swing-arc" d="M0 ${f*span}A${span} ${span} 0 0 ${f === 1 ? 0 : 1} ${span} 0" fill="none" stroke="${color}" stroke-width="${.65*k}"/><path class="door-closed-reference" d="M0 0H${span}" fill="none" stroke="${color}" stroke-width="${.55*k}" stroke-dasharray="${3*k} ${3*k}"/></g>`;
      }
      if (spans.length === 2) svg += openLeaf(spans[0], 0, false) + openLeaf(spans[1], width, true);
      else svg += openLeaf(spans[0], door.hingeSide === 'end' ? width : 0, door.hingeSide === 'end');
    }
    return svg + '</g>';
  }
  function renderDoorSymbol(door, options = {}) {
    if (door.doorSystem === 'open-passage') {
      const k=options.k||1;
      return `<g class="open-passage-symbol" data-door-system="open-passage"><title>Açık geçiş · ${door.width} cm</title><text x="${door.width/2}" y="${-12*k}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${11*k}" fill="#68765b">Açık giriş · ${door.width.toLocaleString('tr-TR',{maximumFractionDigits:1})} cm</text></g>`;
    }
    if (door.doorSystem === 'glazing-module') return renderGlazingDoorSymbol(door, options);
    const k = Number.isFinite(options.k) && options.k > 0 ? options.k : 1;
    const settings = doorTechnicalSettings(door, options.wallThicknessCm || 12), width = door.width;
    const color = xml(options.color || '#4c5e3d'), paper = options.printing ? '#fff' : '#f2f3ed';
    const body = options.printing ? '#f9faf7' : '#e9edde', trim = settings.trimWidthCm, depth = settings.wallThicknessCm, leaf = settings.leafThicknessCm;
    const stroke = .85 * k, fine = .65 * k;
    const center=Number.isFinite(options.wallCenterOffsetCm)?options.wallCenterOffsetCm:0, low=center-depth/2, high=center+depth/2;
    const geometry=globalThis.SOMASS_DOOR_3D||(typeof module!=='undefined'&&module.exports?require('./door-3d.js'):null);
    const layout=geometry.framedLeafPlan(door,{minOffset:low,maxOffset:high},settings),fw=layout.jambWidthCm,f=layout.sign,gap=layout.clearanceCm;
    let svg = `<g class="door-technical-symbol" data-technical-status="${settings.confirmed ? 'measured' : 'schematic'}">`;
    if(options.openingAlreadyCut!==true)svg+=`<line class="door-wall-cut" x1="0" y1="${center}" x2="${width}" y2="${center}" stroke="${paper}" stroke-width="${Math.max(depth + 1, 8 * k)}"/>`;
    const trimAt=(face,side)=>Number.isFinite(options.trimLimits?.[face]?.[side])?Math.max(0,Math.min(trim,options.trimLimits[face][side])):trim;
    for (const [side,x] of [['start',0],['end',width-fw]]) {
      const jambX=side==='start'?gap:x,jambY=low+gap;
      svg += `<g class="door-jamb"><rect x="${jambX}" y="${jambY}" width="${fw-gap}" height="${depth-gap*2}" fill="${body}" stroke="${color}" stroke-width="${stroke}"/><path d="M${jambX + (fw-gap) * .5} ${jambY}V${high-gap}" fill="none" stroke="${color}" stroke-width="${fine}"/></g>`;
      if (trim > 0) for (const [face,ty] of [['front',low-.25-1.2],['back',high+.25]]) {
        const outside=trimAt(face,side),tx=side==='start'?-outside:width-fw,tw=fw+outside;
        svg += `<rect class="door-trim" data-trim-face="${face}" data-trim-side="${side}" x="${tx}" y="${ty}" width="${tw}" height="1.2" fill="${body}" stroke="${color}" stroke-width="${fine}"/>`;
      }
    }
    const schematicLeaves = door.leafCount === 2 && !layout.measuredLeafWidths;
    function openLeaf(info) {
      const span=info.spanCm,hingeX=info.hingeAlongCm,hingeY=info.hingeNormalCm,mirror=info.direction<0;
      const y = f > 0 ? 0 : -span, handleY = f * Math.max(1, span - 8);
      return `<g class="door-open-leaf" data-leaf-index="${info.leafIndex}" data-leaf-span-cm="${span}" transform="translate(${hingeX} ${hingeY})${mirror ? ' scale(-1 1)' : ''}"${schematicLeaves ? ' data-leaf-width="schematic"' : ''}><rect class="door-leaf" x="0" y="${y}" width="${leaf}" height="${span}" fill="${body}" stroke="${color}" stroke-width="${stroke}"/><circle class="door-hinge" cx="0" cy="0" r="${Math.max(.8, leaf * .22)}" fill="${paper}" stroke="${color}" stroke-width="${fine}"/><path class="door-handle" d="M${leaf} ${handleY}h3v${f * 4}M0 ${handleY}h-3" fill="none" stroke="${color}" stroke-width="${stroke}"/><path class="door-swing-arc" d="M0 ${f * span}A${span} ${span} 0 0 ${f === 1 ? 0 : 1} ${span} 0" fill="none" stroke="${color}" stroke-width="${fine}"${schematicLeaves ? ` stroke-dasharray="${3 * k} ${2 * k}"` : ''}/><path class="door-closed-reference" d="M0 0H${span}" fill="none" stroke="${color}" stroke-width="${fine}" stroke-dasharray="${3 * k} ${3 * k}"/></g>`;
    }
    if (door.swing === 'unconfirmed') {
      for (const info of layout.leaves) { const x=info.direction>0?info.hingeAlongCm:info.hingeAlongCm-info.spanCm,y=info.hingeNormalCm+(f>0?-leaf:0); svg += `<rect class="door-leaf door-closed-leaf" data-leaf-index="${info.leafIndex}" data-leaf-span-cm="${info.spanCm}" x="${x}" y="${y}" width="${info.spanCm}" height="${leaf}" fill="${body}" stroke="${color}" stroke-width="${stroke}" stroke-dasharray="${3 * k} ${2 * k}"/>`; }
      svg += `<text class="door-swing-pending" x="${width / 2}" y="${high + 13 * k}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${9 * k}" fill="${color}" paint-order="stroke" stroke="${paper}" stroke-width="${3 * k}">${door.leafCount === 2 ? '2 kanat · ' : ''}${xml(new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(width))} cm · yön bekliyor</text>`;
    } else if (door.leafCount === 2) {
      svg += layout.leaves.map(openLeaf).join('');
      if (schematicLeaves) svg += `<text class="door-leaf-pending" x="${width / 2}" y="${low - 10 * k}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${9 * k}" fill="${color}" paint-order="stroke" stroke="${paper}" stroke-width="${3 * k}">2 kanat · dağılım şematik</text>`;
    } else svg += openLeaf(layout.leaves[0]);
    return svg + '</g>';
  }
  const api = { movementRange, moveDoor, setDoorSide, setDoorHinge, doorTechnicalSettings, validateDoorTechnicalDrawing, setDoorTechnicalDrawing, renderDoorSymbol, renderGlazingDoorSymbol };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  if (!globalThis.document) return;

  const canvas = $('canvas'), drawingPanel = $('drawingPanel');
  let dragging = null;
  function otherPickerActive() {
    return (typeof choosingWallStart !== 'undefined' && choosingWallStart) || globalThis.SOMASS_GUIDE_PICKING || globalThis.SOMASS_TILE_PICKING || globalThis.SOMASS_INSTALLATION_PICKING || globalThis.SOMASS_FLOOR_JOINT_PICKING;
  }
  function release() {
    const active = dragging; dragging = null; canvas.classList.remove('dragging-door');
    if (active) { try { if (canvas.hasPointerCapture(active.pointerId)) canvas.releasePointerCapture(active.pointerId); } catch (_) {} }
    return active;
  }
  function suppressAutoDialog() { if (typeof refreshEasy === 'function') refreshEasy.lastObject = selected; }
  function cancel() { const active = release(); if (active) { suppressAutoDialog(); render(); renderPanels(); } }
  drawingPanel.addEventListener('pointerdown', event => {
    if (dragging && event.pointerId !== dragging.pointerId) cancel();
    if (!canvas.contains(event.target) || event.button !== 0 || event.isPrimary === false || tool !== 'select' || otherPickerActive()) return;
    const target = event.target.closest('[data-id]'), id = target?.dataset.id;
    if (!model.openings.some(o => o.id === id && o.type === 'door')) return;
    event.preventDefault(); event.stopImmediatePropagation();
    const { door, wall, length } = doorIn(model, id);
    selected = id; drawStart = null; globalThis.SOMASS_ACTIVE_MOVE = { kind: 'opening', id }; globalThis.SOMASS_PRECISION?.noteSelection?.('opening', id);
    dragging = { id, motion: globalThis.SOMASS_PRECISION?.createDragMotion?.(), pointerId: event.pointerId, before: copy(model), signature: JSON.stringify(model), origin: rawPoint(event), clientX: event.clientX, clientY: event.clientY, ux: (wall.b.x - wall.a.x) / length, uy: (wall.b.y - wall.a.y) / length, offset: door.offset, moved: false, candidate: null };
    try { canvas.setPointerCapture(event.pointerId); } catch (_) {}
    render();
  }, true);
  drawingPanel.addEventListener('pointermove', event => {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    event.preventDefault(); event.stopImmediatePropagation();
    if (Math.hypot(event.clientX - dragging.clientX, event.clientY - dragging.clientY) < ((globalThis.SOMASS_PRECISION?.enabled?.() || event.shiftKey) ? 1 : 3) && !dragging.moved) return;
    const raw = rawPoint(event), delta = globalThis.SOMASS_PRECISION?.dragDelta?.({ x: raw.x - dragging.origin.x, y: raw.y - dragging.origin.y }, event, dragging.motion) || { x: raw.x - dragging.origin.x, y: raw.y - dragging.origin.y };
    const offset = dragging.offset + delta.x * dragging.ux + delta.y * dragging.uy;
    try {
      const snap = (globalThis.SOMASS_PRECISION ? globalThis.SOMASS_PRECISION.shouldSnap(event) : $('snapEnabled')?.checked && !event.altKey) ? num($('gridSize').value) : 0;
      dragging.candidate = moveDoor(dragging.before, dragging.id, offset, snap); dragging.moved = true;
      canvas.classList.add('dragging-door'); render();
    } catch (error) { dragging.error = error.message; }
  }, true);
  drawingPanel.addEventListener('pointerup', event => {
    if (!dragging || event.pointerId !== dragging.pointerId) return;
    event.preventDefault(); event.stopImmediatePropagation(); const active = release();
    if (!active.moved) { render(); renderPanels(); return; }
    suppressAutoDialog();
    if (JSON.stringify(model) !== active.signature) { render(); renderPanels(); toast('Çizim değiştiği için kapı taşıma iptal edildi.'); return; }
    if (!active.candidate || Math.abs(active.candidate.openings.find(o => o.id === active.id).offset - active.offset) < .0001) { render(); renderPanels(); return; }
    try { const next = validateState(active.candidate); commit(); model = next; changed(); syncFields(); toast('Kapı duvar boyunca taşındı. Geri al ile geri dönebilirsin.'); }
    catch (error) { render(); renderPanels(); toast(error.message); }
  }, true);
  drawingPanel.addEventListener('pointercancel', event => { if (dragging && event.pointerId === dragging.pointerId) { event.preventDefault(); event.stopImmediatePropagation(); cancel(); } }, true);
  document.addEventListener('keydown', event => {
    if (dragging && (event.key === 'Escape' || ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z'))) { event.preventDefault(); event.stopImmediatePropagation(); cancel(); }
  }, true);
  document.addEventListener('click', event => { if (dragging && event.target.closest('[data-tool],#space3dButton,#guidePick,#pickWallStart,#pickTileOrigin,#addSocketTool,#addTrackTool,#addFloorJoint,#moveFloorJoint')) cancel(); }, true);

  function apply(next) { const valid = validateState(next); commit(); model = valid; changed(); }
  const previousSelection = renderSelection;
  renderSelection = function () {
    previousSelection(); const door = model.openings.find(o => o.id === selected && o.type === 'door'); if (!door) return;
    if(door.doorSystem==='open-passage'){if($('flipDoor'))$('flipDoor').remove();const h=$('selectionPanel').querySelector('.section-label h2');if(h)h.textContent='Açık geçiş';return;}
    if ($('flipDoor')) $('flipDoor').hidden = true;
    const controls = document.createElement('section'); controls.className = 'door-edit-controls';
    controls.innerHTML = `<h3>Kapıyı düzenle</h3><p>Kapıyı çizimde tutup duvar boyunca sürükle. Shift ile yavaş sürükle; oklarla ince ayar yap.</p><div class="door-side-actions"><button type="button" id="doorSideOne" class="button secondary ${door.swing !== 'unconfirmed' && !door.flip ? 'chosen' : ''}" aria-pressed="${door.swing !== 'unconfirmed' && !door.flip}">1. tarafa aç</button><button type="button" id="doorSideTwo" class="button secondary ${door.swing !== 'unconfirmed' && door.flip ? 'chosen' : ''}" aria-pressed="${door.swing !== 'unconfirmed' && !!door.flip}">2. tarafa aç</button></div>${door.leafCount === 2 ? '<p>İki kanatlı kapı. Kanat ölçüleri yoksa eşit dağılım şematik gösterilir; kesikli yaylar bunu belirtir.</p>' : `<label>Menteşenin olduğu uç<select id="doorHingeSide" aria-label="Kapı menteşesinin olduğu uç"><option value="start" ${door.hingeSide !== 'end' ? 'selected' : ''}>Duvar başlangıcı tarafı</option><option value="end" ${door.hingeSide === 'end' ? 'selected' : ''}>Duvar bitişi tarafı</option></select></label>`}<p class="door-side-status">${door.swing === 'unconfirmed' ? 'Açılma tarafı henüz seçilmedi.' : `Açılma tarafı: ${door.flip ? '2' : '1'}.`}</p>`;
    try {
      const range = movementRange(model, door.id), note = document.createElement('p');
      note.textContent = range.max - range.min < EPS ? 'İki yandaki açıklıklar nedeniyle bu kapı için boş hareket alanı yok. Önce komşu açıklıkların yerini düzenle.' : `Duvar başlangıcından hareket aralığı: ${fmt(range.min)}–${fmt(range.max)} cm.`;
      controls.append(note);
    } catch (_) {}
    const tech = doorTechnicalSettings(door, model.spaceSettings?.wallThicknessCm || 12), technical = document.createElement('section');
    technical.className = 'door-technical-controls';
    technical.innerHTML = door.doorSystem === 'glazing-module' ? `<h3>Cam cephe modülü</h3><p>Yan camlarla aynı düzlemde iki açılır kanat. Cam yüksekliği ${fmt(model.spaceSettings?.glazingHeightCm||262)} cm.</p>` : `<h3>Kasa ve pervaz ayrıntıları</h3><div class="door-technical-fields"><label>Kasa eni <span>cm</span><input id="doorJambWidth" inputmode="decimal" aria-label="Kapı kasası eni, santimetre" value="${tech.jambWidthCm}"></label><label>Pervaz eni <span>cm</span><input id="doorTrimWidth" inputmode="decimal" aria-label="Kapı pervazı eni, santimetre" value="${tech.trimWidthCm}"></label><label>Kanat kalınlığı <span>cm</span><input id="doorLeafThickness" inputmode="decimal" aria-label="Kapı kanat kalınlığı, santimetre" value="${tech.leafThicknessCm}"></label></div><label class="door-technical-confirm"><input id="doorTechnicalConfirmed" type="checkbox" ${tech.confirmed ? 'checked' : ''}> Bu üç ölçüyü yerinde ölçtüm</label><button id="applyDoorTechnical" type="button" class="button secondary full">Kasa / pervaz ölçülerini uygula</button><p class="door-technical-status">${tech.confirmed ? 'Kasa, pervaz ve kanat kalınlığı yerinde ölçülü olarak kayıtlı.' : 'Şematik başlangıç değerleri; yerinde ölçü bekliyor.'} Plandaki kapı açıklığı, konumu ve açılma yönü aynen korunur. Pervaz istemezsen 0 yaz.</p>`;
    controls.append(technical);
    $('selectionPanel').append(controls);
    if ($('applyDoorTechnical')) $('applyDoorTechnical').onclick = () => {
      try {
        apply(setDoorTechnicalDrawing(model, door.id, { jambWidthCm: $('doorJambWidth').value, trimWidthCm: $('doorTrimWidth').value, leafThicknessCm: $('doorLeafThickness').value, confirmed: $('doorTechnicalConfirmed').checked }));
        toast('Kasa ve pervaz ayrıntıları kaydedildi. Kapı açıklığı ve konumu korundu.');
      } catch (error) { toast(error.message); }
    };
    if(door.doorSystem==='glazing-module'){$('doorSideOne').textContent='İçeri aç';$('doorSideTwo').textContent='Dışarı aç';controls.querySelector('.door-side-status').textContent=door.flip?'Dışarı açılıyor.':'İçeri açılıyor.';}
    $('doorSideOne').onclick = () => apply(setDoorSide(model, door.id, false));
    $('doorSideTwo').onclick = () => apply(setDoorSide(model, door.id, true));
    if ($('doorHingeSide')) $('doorHingeSide').onchange = () => apply(setDoorHinge(model, door.id, $('doorHingeSide').value));
  };
  function doorSvg(plan, door, k, printing) {
    if (globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts(plan, door.wallId).some(([start, end]) => start < door.offset + door.width - .01 && end > door.offset + .01)) return '';
    const { wall, length } = doorIn(plan, door.id), dx = (wall.b.x - wall.a.x) / length, dy = (wall.b.y - wall.a.y) / length;
    const x = wall.a.x + dx * door.offset, y = wall.a.y + dy * door.offset, angle = Math.atan2(dy, dx) * 180 / Math.PI;
    const color = !printing && selected === door.id ? '#7c9a5c' : printing ? '#384331' : '#4c5e3d';
    let out = `<g data-id="${esc(door.id)}" class="door-edit-opening" transform="translate(${x} ${y}) rotate(${angle})">`;
    const section=globalThis.SOMASS_WALL_BODY?.wallSection(plan,door.wallId);
    out += renderDoorSymbol(door, { k, printing, color, wallCenterOffsetCm:section?.centerOffset||0, wallThicknessCm: plan.spaceSettings?.wallThicknessCm || 12, openingAlreadyCut:plan.wallDisplay?.enabled===true, trimLimits:globalThis.SOMASS_WALL_CLAD?.doorTrimLimits?.(plan,door,section) });
    if (!printing) out += `<rect x="${-6 * k}" y="${-10 * k}" width="${door.width + 12 * k}" height="${20 * k}" fill="transparent" pointer-events="all"/>`;
    return out + '</g>';
  }
  const previousScene = renderScene;
  renderScene = function (k = 1, printing = false) {
    let output = previousScene(k, printing), symbols = ''; const plan = !printing && dragging?.candidate ? dragging.candidate : model;
    for (const door of plan.openings.filter(o => o.type === 'door')) {
      const id = esc(door.id).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      output = output.replace(new RegExp(`<g data-id="${id}" transform="[^"]*">[\\s\\S]*?</g>`), '');
      symbols += doorSvg(plan, door, k, printing);
    }
    // Keep technical outlines legible when a placement object covers the opening.
    return output + symbols;
  };
  globalThis.SOMASS_DOORS = { ...api, cancelDrag: cancel };
  render(); renderPanels();
})();
