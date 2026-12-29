/* Wall sockets, ceiling tracks and skirting. Load after space-data and tiles. */
(function () {
  'use strict';
  const copy = value => JSON.parse(JSON.stringify(value));
  const number = value => Number(String(value).trim().replace(',', '.'));
  const round3 = value => Math.round(value * 1000) / 1000;
  const DEFAULT_SKIRTING = { enabled: true, heightCm: 10, depthCm: 1.5, color: '#f0eee8', wallIds: [], roomInteriors: false };

  function dataOf(plan) {
    const value = plan.installations || {};
    return { ...copy(value), sockets: copy(value.sockets || []), tracks: copy(value.tracks || []), skirting: { ...DEFAULT_SKIRTING, ...copy(value.skirting || {}), wallIds: copy(value.skirting?.wallIds || []) } };
  }
  function frameOf(plan, wallId) {
    const wall = plan.walls.find(w => w.id === wallId) || (globalThis.SOMASS_ROOMS?.roomWalls(plan)||[]).find(w=>w.id===wallId);
    if (!wall) throw Error('Prizin bağlı olduğu duvar bulunamadı.');
    const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
    if (length < .01) throw Error('Duvar uzunluğu geçersiz.');
    return { wall, length, ux: (wall.b.x - wall.a.x) / length, uy: (wall.b.y - wall.a.y) / length };
  }
  function socketPosition(plan, socket) {
    const f = frameOf(plan, socket.wallId);
    return { x: f.wall.a.x + f.ux * socket.offset, y: f.wall.a.y + f.uy * socket.offset };
  }
  function updateFixture(plan, kind, value, replaceId = null) {
    if (!['sockets', 'tracks'].includes(kind)) throw Error('Tesisat türü geçersiz.');
    const next = copy(plan); next.installations = dataOf(next);
    const items = next.installations[kind];
    if (replaceId === null) items.push(copy(value));
    else { const index = items.findIndex(item => item.id === replaceId); if (index < 0) throw Error('Bu öğe artık planda yok.'); items[index] = copy(value); }
    return next;
  }
  function removeFixture(plan, kind, id) {
    const next = copy(plan); next.installations = dataOf(next);
    next.installations[kind] = next.installations[kind].filter(item => item.id !== id);
    return next;
  }
  function resizedTrack(track, enteredLength) {
    const length = number(enteredLength), oldLength = Math.hypot(track.b.x - track.a.x, track.b.y - track.a.y);
    if (!Number.isFinite(length) || length < 1 || length > 100000 || oldLength < .01) throw Error('Ray uzunluğu 1 ile 100.000 cm arasında olmalı.');
    const next = copy(track);
    next.b = { x: round3(track.a.x + (track.b.x - track.a.x) * length / oldLength), y: round3(track.a.y + (track.b.y - track.a.y) * length / oldLength) };
    return next;
  }
  function spotsAlong(track) {
    const count = Math.max(0, Math.min(100, Math.floor(track.spotCount === undefined ? 4 : track.spotCount)));
    return Array.from({ length: count }, (_, i) => { const t = (i + .5) / count; return { x: track.a.x + (track.b.x - track.a.x) * t, y: track.a.y + (track.b.y - track.a.y) * t }; });
  }
  function applySkirtingScope(plan) {
    if (!plan || !Array.isArray(plan.walls) || plan.walls.length < 13) throw Error('4–13 arası mağaza duvarları bulunamadı.');
    const next = copy(plan); next.installations = dataOf(next);
    Object.assign(next.installations.skirting, { enabled: true, wallIds: plan.walls.slice(3, 13).map(wall => wall.id), roomInteriors: true });
    return next;
  }
  function skirtingSegments(plan, wallBodies = globalThis.SOMASS_WALL_BODY, spaceData = globalThis.SOMASS_SPACE_DATA, rooms = globalThis.SOMASS_ROOMS) {
    const skirting = dataOf(plan).skirting, result = [];
    if (!skirting.enabled) return result;
    // Retain old explicit main-wall semantics until room interiors are requested.
    if (!skirting.roomInteriors || !wallBodies?.wallBodies) {
      for (const wall of plan.walls || []) {
        if (wall.kind === 'passage' || skirting.wallIds.length && !skirting.wallIds.includes(wall.id)) continue;
        const frame = frameOf(plan,wall.id), section = wallBodies?.wallSection?.(plan,wall.id);
        const sign = section?.interiorSign || 1, offset = (section?.innerOffset || 0) + sign * skirting.depthCm / 2;
        const intervals = wallBodies?.solidWallIntervals?.(plan,wall.id) || spaceData?.solidIntervals?.(plan,wall.id,true) || [];
        for (const part of intervals) {
          const at = along => ({x:wall.a.x+frame.ux*along-frame.uy*offset,y:wall.a.y+frame.uy*along+frame.ux*offset});
          result.push({wallId:wall.id,a:at(part.start),b:at(part.end),depthCm:skirting.depthCm,heightCm:skirting.heightCm,color:skirting.color,normalOffset:offset,insideSign:sign,normal:{x:-frame.uy*sign,z:frame.ux*sign},start:part.start,end:part.end});
        }
      }
      return result;
    }
    const eps = 1e-7, cross = (a,b) => a.x*b.y-a.y*b.x;
    const minus = (a,b) => ({x:a.x-b.x,y:a.y-b.y});
    const area = points => points.reduce((sum,p,i) => sum+cross(p,points[(i+1)%points.length]),0)/2;
    const inside = (p,polygon) => {
      let yes=false;
      for(let i=0,j=polygon.length-1;i<polygon.length;j=i++) {
        const a=polygon[j],b=polygon[i],ab=minus(b,a),ap=minus(p,a);
        if(Math.abs(cross(ab,ap))<eps && p.x>=Math.min(a.x,b.x)-eps && p.x<=Math.max(a.x,b.x)+eps && p.y>=Math.min(a.y,b.y)-eps && p.y<=Math.max(a.y,b.y)+eps) return true;
        if((a.y>p.y)!==(b.y>p.y) && p.x<(b.x-a.x)*(p.y-a.y)/(b.y-a.y)+a.x) yes=!yes;
      }
      return yes;
    };
    // Clip the one-centimetre floor-side probe, retaining exact physical face endpoints.
    function clipped(a,b,polygon) {
      const r=minus(b,a),rr=r.x*r.x+r.y*r.y,cuts=[0,1];
      for(let i=0;i<polygon.length;i++) {
        const c=polygon[i],d=polygon[(i+1)%polygon.length],s=minus(d,c),ca=minus(c,a),den=cross(r,s);
        if(Math.abs(den)>eps) {
          const t=cross(ca,s)/den,u=cross(ca,r)/den;
          if(t>=-eps&&t<=1+eps&&u>=-eps&&u<=1+eps)cuts.push(Math.max(0,Math.min(1,t)));
        } else if(Math.abs(cross(ca,r))<eps && rr>eps) for(const p of [c,d]) {
          const t=((p.x-a.x)*r.x+(p.y-a.y)*r.y)/rr;
          if(t>=-eps&&t<=1+eps)cuts.push(Math.max(0,Math.min(1,t)));
        }
      }
      const sorted=cuts.sort((x,y)=>x-y).filter((x,i,list)=>!i||x-list[i-1]>eps),spans=[];
      for(let i=0;i<sorted.length-1;i++) {
        const lo=sorted[i],hi=sorted[i+1],t=(lo+hi)/2;
        if(hi-lo>eps&&inside({x:a.x+r.x*t,y:a.y+r.y*t},polygon))spans.push([lo,hi]);
      }
      return spans;
    }
    function union(spans) {
      const sorted=spans.filter(s=>s[1]-s[0]>eps).sort((a,b)=>a[0]-b[0]),out=[];
      for(const span of sorted) { const last=out[out.length-1]; if(last&&span[0]<=last[1]+eps)last[1]=Math.max(last[1],span[1]);else out.push([...span]); }
      return out;
    }
    function subtract(spans,cuts) {
      let out=spans;
      for(const [lo,hi] of cuts) out=out.flatMap(([a,b])=>hi<=a+eps||lo>=b-eps?[[a,b]]:[...(lo>a+eps?[[a,Math.min(b,lo)]]:[]),...(hi<b-eps?[[Math.max(a,hi),b]]:[])]);
      return out;
    }
    const bodies=wallBodies.wallBodies(plan), polygons=rooms?.roomPolygons?.(plan)||[], groups=new Map();
    for(const body of bodies) {
      const wall=body.wall,points=body.points;
      if(!wall||wall.kind==='passage'||!Array.isArray(points)||points.length!==4)continue;
      const section=body.section||wallBodies.wallSection?.(plan,body.wallId), frame=section||frameOf(plan,body.wallId);
      const sign=area(points)>=0?1:-1;
      const selectedMain=!wall.roomId&&(!skirting.wallIds.length||skirting.wallIds.includes(body.wallId));
      for(const edge of [0,2]) {
        const a=points[edge],b=points[edge+1],dx=b.x-a.x,dy=b.y-a.y,length=Math.hypot(dx,dy);if(length<.01)continue;
        const normal={x:sign*dy/length,z:-sign*dx/length};
        const probeA={x:a.x+normal.x,y:a.y+normal.z},probeB={x:b.x+normal.x,y:b.y+normal.z};
        const mainFace=selectedMain&&normal.x*(-frame.uy)*(section?.interiorSign||1)+normal.z*frame.ux*(section?.interiorSign||1)>.9;
        let spans=mainFace?[[0,1]]:[];const roomHits=[];
        for(const room of polygons) for(const span of clipped(probeA,probeB,room.points)) { spans.push(span); roomHits.push({span,roomId:room.id}); }
        spans=union(spans);if(!spans.length)continue;
        const occluded=[];
        for(const other of bodies) if(other!==body&&Array.isArray(other.points)) occluded.push(...clipped(probeA,probeB,other.points));
        spans=subtract(spans,union(occluded));if(!spans.length)continue;
        let ux=dx/length,uy=dy/length;if(ux<-eps||(Math.abs(ux)<=eps&&uy<0)){ux=-ux;uy=-uy;}
        const quantum=1e6,key=[ux,uy,normal.x,normal.z,(a.x*normal.x+a.y*normal.z)].map(v=>Math.round(v*quantum)).join(':');
        if(!groups.has(key))groups.set(key,{ux,uy,normal,entries:[]});const group=groups.get(key);
        for(const [lo,hi] of spans) {
          const one={x:a.x+dx*lo,y:a.y+dy*lo},two={x:a.x+dx*hi,y:a.y+dy*hi};
          const t1=one.x*ux+one.y*uy,t2=two.x*ux+two.y*uy;
          const roomIds=roomHits.filter(hit=>Math.min(hi,hit.span[1])-Math.max(lo,hit.span[0])>eps).map(hit=>hit.roomId);
          group.entries.push({lo:Math.min(t1,t2),hi:Math.max(t1,t2),one,wallId:body.wallId,frame,roomIds,mainFace});
        }
      }
    }
    for(const group of groups.values()) {
      const merged=[];
      for(const entry of group.entries.sort((a,b)=>a.lo-b.lo||a.hi-b.hi)) {
        const last=merged[merged.length-1];
        if(last&&entry.lo<=last.hi+1e-5){last.hi=Math.max(last.hi,entry.hi);last.roomIds.push(...entry.roomIds);last.mainFace||=entry.mainFace;}
        else merged.push({...entry,roomIds:[...entry.roomIds]});
      }
      for(const entry of merged) {
        const {ux,uy,normal}=group,base=entry.one,baseT=base.x*ux+base.y*uy;
        const at=t=>({x:base.x+ux*(t-baseT)+normal.x*skirting.depthCm/2,y:base.y+uy*(t-baseT)+normal.z*skirting.depthCm/2});
        const a=at(entry.lo),b=at(entry.hi),frame=entry.frame,left={x:-frame.uy,y:frame.ux};
        const along=p=>(p.x-frame.wall.a.x)*frame.ux+(p.y-frame.wall.a.y)*frame.uy;
        const roomIds=[...new Set(entry.roomIds)];
        result.push({wallId:entry.wallId,a,b,depthCm:skirting.depthCm,heightCm:skirting.heightCm,color:skirting.color,normal,normalOffset:(a.x-frame.wall.a.x)*left.x+(a.y-frame.wall.a.y)*left.y,insideSign:normal.x*left.x+normal.z*left.y>=0?1:-1,start:Math.min(along(a),along(b)),end:Math.max(along(a),along(b)),...(roomIds.length?{roomId:roomIds[0],roomIds}:{}),scope:entry.mainFace?'shop-interior':'room-interior'});
      }
    }
    return result;
  }
  const exported = { dataOf, frameOf, socketPosition, updateFixture, removeFixture, resizedTrack, spotsAlong, skirtingSegments, applySkirtingScope };
  if (typeof module !== 'undefined' && module.exports) module.exports = exported;
  if (!globalThis.document) return;
  const space = globalThis.SOMASS_SPACE_DATA;
  if (!space) throw Error('Mekân verisi yüklenmeden tesisat araçları açılamaz.');

  globalThis.SOMASS_INSTALLATION_PICKING = false;
  let pickMode = null, trackStart = null, preview = null, movingTrackId = null, chosen = null, lastEditorKey = null;
  const panel = document.createElement('section');
  panel.id = 'installationsPanel'; panel.className = 'installations-panel';
  panel.innerHTML = '<details id="installationsDetails"><summary>Priz, ray ve süpürgelik <span id="installationCount"></span></summary><div class="installation-tools"><button type="button" id="addSocketTool" class="button secondary">Priz ekle</button><button type="button" id="addTrackTool" class="button secondary">Spot rayı ekle</button></div><p class="installation-note" id="installationPickNote" role="status">Priz için duvara, ray için zeminde iki noktaya dokun.</p><button type="button" id="cancelInstallationPick" class="installation-cancel" hidden>Vazgeç</button><form id="skirtingForm" class="skirting-form"><label class="skirting-switch"><input type="checkbox" id="showSkirting"> Süpürgelik göster</label><div class="installation-two-fields"><label>Yükseklik <span>cm</span><input id="skirtingHeightCm" inputmode="decimal" aria-label="Süpürgelik yüksekliği, santimetre"></label><label>Kalınlık <span>cm</span><input id="skirtingDepthCm" inputmode="decimal" aria-label="Süpürgelik kalınlığı, santimetre"></label></div><div class="skirting-color-row"><label>Renk <input type="color" id="skirtingColor" aria-label="Süpürgelik rengi"></label><button type="submit" class="button secondary">Uygula</button></div><p class="installation-note">Kapı ve cam açıklıklarında süpürgelik kesilir.</p></form><div id="installationList" class="installation-list"></div><div id="installationEditor" class="installation-editor"></div></details>';
  panel.querySelector('#skirtingForm').insertAdjacentHTML('afterbegin', '<button type="button" id="applyMeasuredSkirtingScope" class="button secondary full">4–13 ve oda içlerine uygula</button><p id="skirtingScopeStatus" class="installation-note" role="status"></p>');
  const tilePanel = $('tileFloorPanel');
  if (tilePanel) tilePanel.after(panel); else $('measurePanel').append(panel);
  const openButton = document.createElement('button'); openButton.type = 'button'; openButton.id = 'openInstallations'; openButton.className = 'button secondary'; openButton.textContent = 'Priz / Ray / Süpürgelik';
  document.querySelector('.easy-actions').append(openButton);
  openButton.onclick = () => { $('installationsDetails').open = !$('installationsDetails').open; if ($('installationsDetails').open) panel.scrollIntoView({ block: 'nearest' }); };
  const currentData = () => space.getInstallations(model);
  function commitNext(next) {
    space.validateSpaceData(next);
    const valid = validateState(next);
    commit(); model = valid; changed(); syncFields();
  }
  function cancelPick(shouldRender = true) {
    pickMode = null; trackStart = null; preview = null; movingTrackId = null;
    globalThis.SOMASS_INSTALLATION_PICKING = false;
    refreshPanel(); if (shouldRender) render();
  }
  function beginPick(kind, trackId = null) {
    if (pickMode === kind && !trackId) { cancelPick(); return; }
    globalThis.SOMASS_TILE_FLOOR?.cancelPick(false);
    setTool('select');
    pickMode = kind; movingTrackId = trackId; trackStart = null; preview = null;
    globalThis.SOMASS_INSTALLATION_PICKING = true;
    $('installationsDetails').open = true;
    refreshPanel(); render();
    toast(kind === 'socket' ? 'Prizin geleceği duvara dokun.' : 'Rayın ilk noktasını, sonra bitişini seç.');
  }
  function selectFixture(kind, id) {
    chosen = { kind, id }; selected = null; lastEditorKey = null;
    $('installationsDetails').open = true; render(); renderPanels();
    panel.scrollIntoView({ block: 'nearest' });
  }
  function readHeight(value, allowAutomatic = false) {
    if (allowAutomatic && String(value).trim() === '') return null;
    const height = number(value), ceiling = space.getSettings(model).ceilingHeightCm;
    if (!Number.isFinite(height) || height < 0 || height > ceiling) throw Error(`Yükseklik 0 ile ${fmt(ceiling)} cm arasında olmalı.`);
    return height;
  }
  function socketOnSolidWall(wallId, offset) {
    return space.solidIntervals(model, wallId, true).some(part => offset >= part.start - .005 && offset <= part.end + .005);
  }
  $('addSocketTool').onclick = () => beginPick('socket');
  $('addTrackTool').onclick = () => beginPick('track');
  $('cancelInstallationPick').onclick = () => cancelPick();
  $('applyMeasuredSkirtingScope').onclick = () => { try { commitNext(applySkirtingScope(model)); toast('Süpürgelik 4–13 numaralı duvarlara ve oda içlerine uygulandı.'); } catch (error) { toast(error.message); } };
  $('showSkirting').onchange = () => {
    const next = copy(model); next.installations = dataOf(next); next.installations.skirting.enabled = $('showSkirting').checked;
    try { commitNext(next); } catch (error) { toast(error.message); refreshPanel(); }
  };
  $('skirtingForm').onsubmit = event => {
    event.preventDefault();
    try {
      const height = number($('skirtingHeightCm').value), depth = number($('skirtingDepthCm').value);
      if (!Number.isFinite(height) || height < .1 || height > 100 || !Number.isFinite(depth) || depth < .1 || depth > 20) throw Error('Süpürgelik yüksekliğini 0,1–100 cm, kalınlığını 0,1–20 cm arasında gir.');
      const next = copy(model); next.installations = dataOf(next);
      Object.assign(next.installations.skirting, { enabled: $('showSkirting').checked, heightCm: height, depthCm: depth, color: $('skirtingColor').value });
      commitNext(next); toast('Süpürgelik ölçüleri kaydedildi.');
    } catch (error) { toast(error.message); }
  };
  function refreshEditor(data) {
    const item = chosen && data[chosen.kind].find(value => value.id === chosen.id);
    if (!item) { chosen = null; lastEditorKey = null; $('installationEditor').innerHTML = ''; return; }
    const key = `${chosen.kind}:${JSON.stringify(item)}`;
    if (key === lastEditorKey) return;
    lastEditorKey = key;
    const socket = chosen.kind === 'sockets', row = (id, title, value, placeholder = '') => `<label>${title}<input id="${id}" inputmode="decimal" value="${value === null ? '' : esc(value)}" placeholder="${esc(placeholder)}"></label>`;
    $('installationEditor').innerHTML = `<h3>${socket ? 'Priz' : 'Spot rayı'} düzenle</h3><form id="fixtureEditForm"><label>Adı<input id="fixtureLabel" value="${esc(item.label || '')}" maxlength="80"></label>${socket ? `<div class="installation-two-fields">${row('fixtureOffset', 'Duvar başından (cm)', item.offset)}${row('fixtureHeight', 'Yerden yükseklik (cm)', item.heightCm)}</div><p class="installation-note">${model.walls.some(w=>w.id===item.wallId)?'Duvar '+(model.walls.findIndex(w=>w.id===item.wallId)+1):'Oda duvarı'} üzerine bağlı.</p>` : `${row('fixtureLength', 'Ray uzunluğu (cm)', round3(Math.hypot(item.b.x - item.a.x, item.b.y - item.a.y)))}<div class="installation-two-fields">${row('fixtureHeight', 'Yerden yükseklik (cm)', item.heightCm, 'Tavanın 8 cm altı')}${row('fixtureSpots', 'Spot adedi', item.spotCount)}</div><button type="button" id="moveFixtureTrack" class="button secondary full">Rayın yerini yeniden seç</button>`}<div class="installation-edit-actions"><button type="submit" class="button primary">Kaydet</button><button type="button" id="deleteFixture" class="installation-delete">Sil</button></div></form>`;
    $('fixtureEditForm').onsubmit = event => {
      event.preventDefault();
      try {
        let nextItem = copy(item);
        nextItem.label = $('fixtureLabel').value.trim() || (socket ? 'Priz' : 'Spot rayı');
        nextItem.heightCm = readHeight($('fixtureHeight').value, !socket);
        if (socket) {
          const frame = space.getWallFrame(model, item.wallId), offset = number($('fixtureOffset').value);
          if (!Number.isFinite(offset) || offset < 0 || offset > frame.length || !socketOnSolidWall(item.wallId, offset)) throw Error('Priz, duvarın dolu bir bölümünde kalmalı; kapı veya cam üzerine gelemez.');
          nextItem.offset = offset;
        } else {
          nextItem = resizedTrack(nextItem, $('fixtureLength').value);
          const count = number($('fixtureSpots').value);
          if (!Number.isInteger(count) || count < 0 || count > 100) throw Error('Spot adedini 0 ile 100 arasında tam sayı olarak gir.');
          nextItem.spotCount = count;
        }
        commitNext(updateFixture(model, chosen.kind, nextItem, item.id)); toast('Öğe güncellendi.');
      } catch (error) { toast(error.message); }
    };
    $('deleteFixture').onclick = () => {
      try { const next = removeFixture(model, chosen.kind, item.id); chosen = null; commitNext(next); toast('Öğe silindi. Geri al ile geri getirebilirsin.'); }
      catch (error) { toast(error.message); }
    };
    if ($('moveFixtureTrack')) $('moveFixtureTrack').onclick = () => beginPick('track', item.id);
  }
  function refreshPanel() {
    const data = currentData(), count = data.sockets.length + data.tracks.length;
    $('installationCount').textContent = count ? String(count) : '';
    $('showSkirting').checked = data.skirting.enabled;
    const scopedWalls = data.skirting.wallIds.map(id => model.walls.findIndex(wall => wall.id === id) + 1).filter(index => index > 0);
    $('skirtingScopeStatus').textContent = `${data.skirting.enabled ? 'Gösteriliyor' : 'Gizli'} · Mağaza: ${scopedWalls.length ? scopedWalls.join(', ') + '. duvarlar' : 'tüm uygun duvarlar'} · Oda içleri: ${data.skirting.roomInteriors ? 'dahil' : 'ayrı seçilmedi'}.`;
    for (const [id, value] of [['skirtingHeightCm', data.skirting.heightCm], ['skirtingDepthCm', data.skirting.depthCm], ['skirtingColor', data.skirting.color]]) if (document.activeElement !== $(id)) $(id).value = value;
    $('addSocketTool').setAttribute('aria-pressed', String(pickMode === 'socket'));
    $('addTrackTool').setAttribute('aria-pressed', String(pickMode === 'track'));
    $('cancelInstallationPick').hidden = !pickMode;
    $('installationPickNote').textContent = pickMode === 'socket' ? 'Prizin geleceği dolu duvar bölümüne dokun.' : pickMode === 'track' ? trackStart ? 'Şimdi rayın bitiş noktasını seç.' : 'Rayın ilk noktasını seç.' : 'Priz için duvara, ray için zeminde iki noktaya dokun.';
    $('canvas').classList.toggle('choosing-installation', !!pickMode);
    const rows = [];
    for (const kind of ['sockets', 'tracks']) for (const [i, item] of data[kind].entries()) rows.push(`<button type="button" data-fixture-kind="${kind}" data-fixture-id="${esc(item.id)}" class="${chosen?.id === item.id ? 'is-selected' : ''}"><span>${esc(item.label || `${kind === 'sockets' ? 'Priz' : 'Ray'} ${i + 1}`)}</span><small>${kind === 'sockets' ? `${fmt(item.heightCm)} cm yüksekte` : `${item.spotCount} spot`}</small></button>`);
    $('installationList').innerHTML = rows.join('');
    refreshEditor(data);
  }
  $('installationList').addEventListener('click', event => { const item = event.target.closest('[data-fixture-id]'); if (item) selectFixture(item.dataset.fixtureKind, item.dataset.fixtureId); });

  const drawingPanel = $('drawingPanel'), canvas = $('canvas');
  drawingPanel.addEventListener('pointerdown', event => {
    if (!canvas.contains(event.target) || event.button !== 0 || event.isPrimary === false) return;
    if (!pickMode) {
      if (globalThis.SOMASS_GUIDE_PICKING) return;
      const target = event.target.closest('[data-installation-id]');
      if (target) { event.preventDefault(); event.stopImmediatePropagation(); selectFixture(target.dataset.installationKind, target.dataset.installationId); }
      return;
    }
    event.preventDefault(); event.stopImmediatePropagation();
    try {
      const raw = rawPoint(event);
      if (pickMode === 'socket') {
        const hit = nearestWall(raw);
        if (!hit || hit.d > 20 / camera.z) throw Error('Priz eklemek için bir duvara dokun.');
        const offset = round3(Math.max(0, Math.min(hit.L, hit.t)));
        if (!socketOnSolidWall(hit.w.id, offset)) throw Error('Cam veya kapı yerine dolu duvar bölümünü seç.');
        const socket = { id: uid(), wallId: hit.w.id, offset, heightCm: 30, label: `Priz ${currentData().sockets.length + 1}` };
        const next = updateFixture(model, 'sockets', socket);
        cancelPick(false); chosen = { kind: 'sockets', id: socket.id }; commitNext(next); toast('Priz eklendi. Yüksekliğini aşağıdaki alandan değiştirebilirsin.');
      } else if (!trackStart) {
        trackStart = snapped(raw); preview = copy(trackStart); refreshPanel(); render();
      } else {
        const end = snapped(raw, trackStart);
        if (dist(trackStart, end) < 1) throw Error('Rayın bitişi başlangıcından en az 1 cm uzakta olmalı.');
        const old = movingTrackId && currentData().tracks.find(item => item.id === movingTrackId);
        const track = old ? { ...copy(old), a: copy(trackStart), b: end } : { id: uid(), a: copy(trackStart), b: end, heightCm: null, spotCount: 4, label: `Spot rayı ${currentData().tracks.length + 1}` };
        const next = updateFixture(model, 'tracks', track, movingTrackId);
        cancelPick(false); chosen = { kind: 'tracks', id: track.id }; commitNext(next); toast('Spot rayı eklendi. Spot adedini ve yüksekliğini düzenleyebilirsin.');
      }
    } catch (error) { toast(error.message); }
  }, true);
  drawingPanel.addEventListener('pointermove', event => { if (pickMode !== 'track' || !trackStart || !canvas.contains(event.target)) return; preview = snapped(rawPoint(event), trackStart); render(); }, true);
  document.addEventListener('keydown', event => { if (event.key === 'Escape' && pickMode) { event.preventDefault(); event.stopPropagation(); cancelPick(); } }, true);
  document.addEventListener('click', event => { if (pickMode && event.target.closest('[data-tool],[data-segment-kind],#pickWallStart,#pickTileOrigin')) cancelPick(false); }, true);
  const previousSetTool = setTool;
  setTool = function (next) { if (pickMode) cancelPick(false); previousSetTool(next); };

  function fixtureScene(k, printing) {
    const data = currentData(); let out = '';
    for (const part of skirtingSegments(model)) out += `<path class="skirting-plan" data-skirting-wall="${esc(part.wallId)}" pointer-events="none" d="M${part.a.x} ${part.a.y}L${part.b.x} ${part.b.y}" stroke="${esc(part.color)}" stroke-width="${Math.max(.6*k,part.depthCm)}" fill="none"/>`;
    for (const [i, socket] of data.sockets.entries()) {
      if(globalThis.SOMASS_ROOM_WALL_EDIT?.isOffsetVisible?.(model,socket.wallId,socket.offset)===false)continue;
      const p = socketPosition(model, socket), f = space.getWallFrame(model, socket.wallId), on = !printing && chosen?.id === socket.id, color = on ? '#b46d35' : '#926447';
      out += `<g data-installation-kind="sockets" data-installation-id="${esc(socket.id)}" class="installation-symbol" data-fixture-selected="${on}" transform="translate(${p.x} ${p.y})"><circle r="${14 * k}" fill="transparent"/><rect x="${-7 * k}" y="${-6 * k}" width="${14 * k}" height="${12 * k}" rx="${2 * k}" fill="#fff8ee" stroke="${color}" stroke-width="${1.8 * k}"/>${socket.electricalType==='electrical-plate'?`<text x="0" y="0" dominant-baseline="middle" text-anchor="middle" font-size="${9*k}" fill="${color}">?</text>`:`<circle cx="${-2.5*k}" r="${1.2*k}" fill="${color}"/><circle cx="${2.5*k}" r="${1.2*k}" fill="${color}"/>`}<text class="fixture-label" x="0" y="${-12 * k}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${9 * k}" fill="${color}" paint-order="stroke" stroke="#f6f5ee" stroke-width="${3 * k}">${esc(socket.code||'P'+(i+1))}${socket.approximate?' ≈':''} · ${fmt(socket.heightCm)} cm</text></g>`;
    }
    for (const [i, track] of data.tracks.entries()) {
      const on = !printing && chosen?.id === track.id, color = on ? '#98713d' : '#52777c';
      out += `<g data-installation-kind="tracks" data-installation-id="${esc(track.id)}" class="installation-symbol" data-fixture-selected="${on}"><path d="M${track.a.x} ${track.a.y}L${track.b.x} ${track.b.y}" stroke="transparent" stroke-width="${20 * k}"/><path d="M${track.a.x} ${track.a.y}L${track.b.x} ${track.b.y}" stroke="${color}" stroke-width="${2 * k}" stroke-dasharray="${7 * k} ${4 * k}"/>`;
      for (const p of spotsAlong(track)) out += `<circle cx="${p.x}" cy="${p.y}" r="${4 * k}" fill="#f4e2af" stroke="${color}" stroke-width="${1.2 * k}"/>`;
      out += `<text class="fixture-label" x="${(track.a.x + track.b.x) / 2}" y="${(track.a.y + track.b.y) / 2 - 10 * k}" text-anchor="middle" font-family="Arial,sans-serif" font-size="${9 * k}" fill="${color}" paint-order="stroke" stroke="#f6f5ee" stroke-width="${3 * k}">R${i + 1} · ${track.spotCount} spot</text></g>`;
    }
    return out;
  }
  const previousScene = renderScene;
  renderScene = function (k = 1, printing = false) { return previousScene(k, printing) + fixtureScene(k, printing); };
  const previousRender = render;
  render = function () {
    previousRender();
    if (pickMode === 'track' && trackStart) {
      const k = 1 / camera.z, end = preview || trackStart;
      canvas.insertAdjacentHTML('beforeend', `<g pointer-events="none"><circle cx="${trackStart.x}" cy="${trackStart.y}" r="${6 * k}" fill="#e6c58c" stroke="#876c48" stroke-width="${k}"/><path d="M${trackStart.x} ${trackStart.y}L${end.x} ${end.y}" stroke="#997a49" stroke-width="${2 * k}" stroke-dasharray="${6 * k} ${4 * k}"/></g>`);
    }
  };
  const previousPanels = renderPanels;
  renderPanels = function () { previousPanels(); refreshPanel(); };
  globalThis.SOMASS_INSTALLATIONS = { ...exported, cancelPick, refresh: () => { render(); refreshPanel(); } };
  refreshPanel(); render();
})();
