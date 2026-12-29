/* Measured room markers become room geometry; surveyed showroom walls stay unchanged. */
(function () {
  'use strict';
  const EPS = 1e-7, copy = value => JSON.parse(JSON.stringify(value));
  const specs = [
    { markerId: '18056a8f-3b29-46b1-8188-914cbe18eb06', label: 'Oda 1', hostWallId: 'b096fd7a-9959-40a9-b074-b9903a41cd86', hostWallIds: ['06ab05af-ad6a-4027-add2-759306c5ca6d', 'b096fd7a-9959-40a9-b074-b9903a41cd86'] },
    { markerId: 'c4b3dbb4-3349-4445-b29f-afbc05b9f576', label: 'Oda 2', hostWallId: 'e656f89a-d41f-4c39-ad24-cedf5754e9e1', hostWallIds: ['e656f89a-d41f-4c39-ad24-cedf5754e9e1', 'a7075503-c94f-4a95-ac85-cebc0e8a1b55'] },
    { markerId: 'a42a4ad4-0489-4388-91c6-0e75362b7eec', label: 'Oda 3', hostWallId: '739709dc-f0b6-405b-a5cb-c1424d9a34b5', hostWallIds: ['739709dc-f0b6-405b-a5cb-c1424d9a34b5'] },
    { markerId: '36c1b95c-f039-4d37-a762-6083db989dcf', label: 'Oda 4', hostWallId: '739709dc-f0b6-405b-a5cb-c1424d9a34b5', hostWallIds: ['739709dc-f0b6-405b-a5cb-c1424d9a34b5'] }
  ];
  const columnSpec = {
    id: 'wall8-structural-column', label: 'Kolon',
    wallIds: ['1d8c1fc3-1ddb-4dfa-845c-526b73299136', '129ca324-dcfb-4cfc-b95e-e6c517b41b9c', '008ac859-60ac-4d4b-8204-4d6631f3df5f'],
    anchors: [
      { wallId: '1d8c1fc3-1ddb-4dfa-845c-526b73299136', end: 'a' },
      { wallId: '1d8c1fc3-1ddb-4dfa-845c-526b73299136', end: 'b' },
      { wallId: '129ca324-dcfb-4cfc-b95e-e6c517b41b9c', end: 'b' },
      { wallId: '008ac859-60ac-4d4b-8204-4d6631f3df5f', end: 'b' }
    ]
  };
  const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Math.abs(p.x) <= 1e7 && Math.abs(p.y) <= 1e7;
  const safeId = value => typeof value === 'string' && /^[A-Za-z0-9_-]{1,150}$/.test(value);
  const xml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  function signedArea(points) {
    return points.reduce((sum, a, i) => { const b = points[(i + 1) % points.length]; return sum + a.x * b.y - b.x * a.y; }, 0) / 2;
  }
  function simplePolygon(points) {
    if (!Array.isArray(points) || points.length < 3 || points.length > 16 || !points.every(finitePoint) || Math.abs(signedArea(points)) < 1) return false;
    const orient = (a,b,c) => (b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x);
    const on = (a,b,c) => Math.abs(orient(a,b,c)) <= EPS && c.x >= Math.min(a.x,b.x)-EPS && c.x <= Math.max(a.x,b.x)+EPS && c.y >= Math.min(a.y,b.y)-EPS && c.y <= Math.max(a.y,b.y)+EPS;
    const intersects = (a,b,c,d) => { const p=orient(a,b,c),q=orient(a,b,d),r=orient(c,d,a),s=orient(c,d,b);return ((p>EPS&&q<-EPS||p<-EPS&&q>EPS)&&(r>EPS&&s<-EPS||r<-EPS&&s>EPS))||on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b); };
    for (let i=0;i<points.length;i++) {
      const a=points[i],b=points[(i+1)%points.length];
      if (Math.hypot(b.x-a.x,b.y-a.y) <= EPS) return false;
      for (let j=i+1;j<points.length;j++) {
        if (j===i+1 || i===0&&j===points.length-1) continue;
        if (intersects(a,b,points[j],points[(j+1)%points.length])) return false;
      }
    }
    return true;
  }
  function corners(room) {
    if (room.points !== undefined) {
      if (!simplePolygon(room.points)) throw Error('Odanın kapalı sınırı geçersiz.');
      return room.points.map(point => ({ x: point.x, y: point.y }));
    }
    const radians = room.rotation * Math.PI / 180, cos = Math.cos(radians), sin = Math.sin(radians);
    return [[-room.w / 2, -room.h / 2], [room.w / 2, -room.h / 2], [room.w / 2, room.h / 2], [-room.w / 2, room.h / 2]].map(p => ({ x: room.x + p[0] * cos - p[1] * sin, y: room.y + p[0] * sin + p[1] * cos }));
  }
  function validateRooms(plan) {
    if (plan.rooms !== undefined && (!Array.isArray(plan.rooms) || plan.rooms.length > 100)) throw Error('Oda listesi geçersiz.');
    if (plan.structuralColumns !== undefined && (!Array.isArray(plan.structuralColumns) || plan.structuralColumns.length > 100)) throw Error('Kolon görünümü listesi geçersiz.');
    const ids = new Set([...(plan.walls || []), ...(plan.objects || []), ...(plan.openings || [])].map(item => item.id)), codes = new Set();
    for (const item of [...(plan.objects || []), ...(plan.rooms || []), ...(plan.structuralColumns || [])]) if (item.code !== undefined) {
      if (typeof item.code !== 'string' || !/^[A-Za-z0-9_-]{1,20}$/.test(item.code) || codes.has(item.code)) throw Error('Oda ve kolon kodları benzersiz olmalı.');
      codes.add(item.code);
    }
    for (const room of plan.rooms || []) {
      if (!room || !safeId(room.id) || ids.has(room.id) || typeof room.label !== 'string' || room.label.length > 80 || !finitePoint(room) || ![room.w, room.h, room.rotation].every(Number.isFinite) || room.w < 1 || room.h < 1 || room.w > 100000 || room.h > 100000 || !safeId(room.sourceObjectId)) throw Error('Odanın konumunu ve ölçülerini kontrol et.');
      if (!Array.isArray(room.hostWallIds) || !room.hostWallIds.length || !room.hostWallIds.includes(room.hostWallId) || room.hostWallIds.some(id => !(plan.walls || []).some(wall => wall.id === id))) throw Error('Odanın bağlı duvarını kontrol et.');
      const polygon = corners(room);
      if (!simplePolygon(polygon)) throw Error('Odanın kapalı sınırı geçersiz.');
      if (room.openEdges !== undefined && (!Array.isArray(room.openEdges) || room.openEdges.length > polygon.length || new Set(room.openEdges).size !== room.openEdges.length || room.openEdges.some(index => !Number.isInteger(index) || index < 0 || index >= polygon.length))) throw Error('Kaldırılan oda duvarlarını kontrol et.');
      ids.add(room.id);
    }
    for (const column of plan.structuralColumns || []) {
      if (!column || !safeId(column.id) || ids.has(column.id) || typeof column.label !== 'string' || column.label.length > 80 || !Array.isArray(column.anchors) || column.anchors.length < 3 || column.anchors.length > 16) throw Error('Kolon görünümü geçersiz.');
      const points = column.anchors.map(anchor => {
        const wall = (plan.walls || []).find(item => item.id === anchor.wallId);
        if (!wall || !['a', 'b'].includes(anchor.end) || !finitePoint(wall[anchor.end])) throw Error('Kolonun bağlı duvarı bulunamadı.');
        return wall[anchor.end];
      });
      if (Math.abs(signedArea(points)) < 1) throw Error('Kolon görünümünün alanı geçersiz.');
      ids.add(column.id);
    }
    globalThis.SOMASS_ROOM_WALL_EDIT?.validate?.(plan);
    return plan;
  }
  function convertRoomMarkers(plan) {
    if (!plan || !Array.isArray(plan.objects) || !Array.isArray(plan.walls)) throw Error('Oda eklenecek plan bulunamadı.');
    const next = copy(plan), rooms = next.rooms || [];
    let found = 0;
    for (const spec of specs) {
      const marker = next.objects.find(item => item.id === spec.markerId);
      const id = 'room-' + spec.markerId;
      if (!marker) { if (rooms.some(room => room.sourceObjectId === spec.markerId)) found++; continue; }
      if (marker.type !== 'column') throw Error('Oda işaretinin türü değişmiş; yerleşimi önce kontrol et.');
      const room = { id, label: spec.label, sourceObjectId: marker.id, sourceSnapshot: copy(marker), x: marker.x, y: marker.y, w: marker.w, h: marker.h, rotation: marker.rotation, hostWallId: spec.hostWallId, hostWallIds: copy(spec.hostWallIds), source: 'user-room-marker', dimensionsConfirmed: true, placementConfirmed: false };
      const existing = rooms.findIndex(item => item.id === id);
      if (existing >= 0) rooms[existing] = room; else rooms.push(room);
      next.objects = next.objects.filter(item => item.id !== marker.id); found++;
    }
    if (!found) throw Error('Dönüştürülecek oda işaretleri bulunamadı.');
    next.rooms = rooms;
    next.structuralColumns = next.structuralColumns || [];
    if (!next.structuralColumns.some(item => item.id === columnSpec.id)) next.structuralColumns.push(copy(columnSpec));
    return assignCodes(validateRooms(next));
  }
  function roomPolygons(plan) {
    return (plan.rooms || []).map(room => { const points = corners(room); return { ...room, points, areaM2: room.points === undefined ? room.w * room.h / 10000 : Math.abs(signedArea(points)) / 10000 }; });
  }
  function sharedHost(plan, room, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy), threshold = (plan.spaceSettings?.wallThicknessCm || 12) + 3;
    if (length < EPS) return null;
    let best = null;
    for (const id of room.hostWallIds || []) {
      const wall = (plan.walls || []).find(item => item.id === id); if (!wall) continue;
      const wx = wall.b.x - wall.a.x, wy = wall.b.y - wall.a.y, wl = Math.hypot(wx, wy);
      if (wl < EPS || Math.abs(dx * wy - dy * wx) / (length * wl) > .025) continue;
      const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
      const distance = Math.abs((mid.x - wall.a.x) * wy - (mid.y - wall.a.y) * wx) / wl;
      const t1 = ((a.x - wall.a.x) * wx + (a.y - wall.a.y) * wy) / wl, t2 = ((b.x - wall.a.x) * wx + (b.y - wall.a.y) * wy) / wl;
      if (distance <= threshold && Math.min(Math.max(t1, t2), wl) - Math.max(Math.min(t1, t2), 0) > 1 && (!best || distance < best.distance)) best = { id, distance };
    }
    return best?.id || null;
  }
  function roomWalls(plan) {
    const result = [];
    for (const room of roomPolygons(plan)) for (let i = 0; i < room.points.length; i++) {
      const a = room.points[i], b = room.points[(i + 1) % room.points.length];
      result.push({ id: room.id + '-wall-' + (i + 1), a: { ...a }, b: { ...b }, material: 'wall', measured: true, roomId: room.id, hostWallId: room.hostWallId, hostWallIds: copy(room.hostWallIds), sharedWallId: sharedHost(plan, room, a, b), roomEdgeIndex: i });
    }
    return result;
  }
  function structuralColumnPolygons(plan) {
    return (plan.structuralColumns || []).map(column => {
      const points = column.anchors.map(anchor => {
        const wall = (plan.walls || []).find(item => item.id === anchor.wallId); return wall?.[anchor.end];
      });
      return points.every(finitePoint) ? { ...column, points: points.map(point => ({ ...point })), areaM2: Math.abs(signedArea(points)) / 10000 } : null;
    }).filter(Boolean);
  }
  function structuralColumnFootprints(plan) {
    return structuralColumnPolygons(plan).map(column => {
      const amount = Math.max(0, column.columnAppearance?.chamferCm || 0), points = column.points;
      if (!amount) return column;
      return { ...column, points: points.flatMap((point, i) => {
        const previous = points[(i + points.length - 1) % points.length], next = points[(i + 1) % points.length];
        const before = Math.hypot(previous.x - point.x, previous.y - point.y), after = Math.hypot(next.x - point.x, next.y - point.y), trim = Math.min(amount, before / 3, after / 3);
        return [{ x: point.x + (previous.x - point.x) * trim / before, y: point.y + (previous.y - point.y) * trim / before }, { x: point.x + (next.x - point.x) * trim / after, y: point.y + (next.y - point.y) * trim / after }];
      }) };
    });
  }
  function nextColumnCode(plan) {
    const used = new Set([...(plan.objects || []), ...(plan.rooms || []), ...(plan.structuralColumns || [])].map(item => item.code).filter(Boolean));
    let index = 1; while (used.has('K' + String(index).padStart(2, '0'))) index++;
    return 'K' + String(index).padStart(2, '0');
  }
  function assignCodes(plan) {
    const next = copy(plan), used = new Set([...(next.objects || []), ...(next.rooms || []), ...(next.structuralColumns || [])].map(item => item.code).filter(Boolean));
    function take(prefix) {
      let index = 1; while (used.has(prefix + String(index).padStart(2, '0'))) index++;
      const code = prefix + String(index).padStart(2, '0'); used.add(code); return code;
    }
    for (const room of [...(next.rooms || [])].sort((a, b) => a.y - b.y || a.x - b.x)) if (!room.code) room.code = take('O');
    const columns = (next.objects || []).filter(item => item.type === 'column').map(item => ({ item, x: item.x, y: item.y }));
    for (const column of structuralColumnPolygons(next)) {
      const center = column.points.reduce((sum, point) => ({ x: sum.x + point.x / column.points.length, y: sum.y + point.y / column.points.length }), { x: 0, y: 0 });
      columns.push({ item: next.structuralColumns.find(item => item.id === column.id), ...center });
    }
    for (const column of columns.sort((a, b) => a.y - b.y || a.x - b.x)) if (!column.item.code) column.item.code = take('K');
    return validateRooms(next);
  }
  function renderRoomSvg(plan, k = 1, printing = false) {
    const fmt = value => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(value);
    let svg = '';
    for (const room of roomPolygons(plan)) {
      const color = printing ? '#5e6c52' : '#819374', paper = printing ? '#fff' : '#f6f5ec';
      svg += '<g class="room-floor" data-room-id="' + xml(room.id) + '" pointer-events="none"><polygon points="' + room.points.map(point => point.x + ',' + point.y).join(' ') + '" fill="none" stroke="none"/><text x="' + room.x + '" y="' + (room.y - 8 * k) + '" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="' + 13 * k + '" fill="' + color + '">' + xml((room.code ? room.code + ' · ' : '') + room.label) + '</text><text x="' + room.x + '" y="' + (room.y + 11 * k) + '" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="' + 10 * k + '" fill="' + color + '">' + (room.dimensionsConfirmed === false ? '≈' : '') + fmt(room.w) + ' × ' + fmt(room.h) + ' cm' + (Math.abs(room.rotation % 180) > .01 ? ' · ' + fmt(room.rotation) + '°' : '') + '</text></g>';
    }
    return svg;
  }
  function renderStructuralSvg(plan, k = 1, printing = false) {
    const columns = structuralColumnFootprints(plan); if (!columns.length) return '';
    const merged = plan.wallDisplay?.enabled === true && typeof globalThis.SOMASS_WALL_BODY?.drawingBodies === 'function';
    const id = printing ? 'somass-column-hatch-print' : 'somass-column-hatch';
    let svg = '<defs><pattern id="' + id + '" patternUnits="userSpaceOnUse" width="' + 7 * k + '" height="' + 7 * k + '" patternTransform="rotate(45)"><rect width="100%" height="100%" fill="' + (printing ? '#e4e8dc' : '#d7dfc9') + '"/><path d="M0 0V' + 7 * k + '" fill="none" stroke="#78866a" stroke-width="' + .75 * k + '"/></pattern></defs>';
    for (const column of columns) {
      const center = column.points.reduce((sum, point) => ({ x: sum.x + point.x / column.points.length, y: sum.y + point.y / column.points.length }), { x: 0, y: 0 });
      svg += '<g class="structural-column" data-structural-column="' + xml(column.id) + '" pointer-events="none"><polygon points="' + column.points.map(point => point.x + ',' + point.y).join(' ') + '" fill="' + (merged ? 'transparent' : 'url(#' + id + ')') + '" stroke="' + (merged ? 'none' : '#62734f') + '" stroke-width="' + 1.2 * k + '"/><text x="' + center.x + '" y="' + center.y + '" text-anchor="middle" dominant-baseline="middle" font-family="Arial,sans-serif" font-size="' + 9 * k + '" fill="#536346" paint-order="stroke" stroke="' + (printing ? '#fff' : '#e0e6d6') + '" stroke-width="' + 2 * k + '">' + xml(column.code || column.label) + '</text></g>';
    }
    return svg;
  }
  const api = { convertRoomMarkers, roomPolygons, roomWalls, structuralColumnPolygons, structuralColumnFootprints, validateRooms, renderRoomSvg, renderStructuralSvg, assignCodes, nextColumnCode, markerIds: specs.map(spec => spec.markerId) };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.SOMASS_ROOMS = api;
  // The first load supplies validation/derived frames before app.js restores a plan.
  // The later load attaches the editor once the shared model exists.
  if (!globalThis.document || typeof model === 'undefined') return;
  const panel = document.createElement('section'); panel.id = 'roomGeometryPanel'; panel.className = 'room-geometry-panel';
  panel.innerHTML = '<h3>Odalar ve kolon görünümü</h3><p>Oda yerlerini gösteren dört blok, kendi ölçüleriyle oda sınırına çevrilir. Gerçek kolonlar korunur.</p><button id="applyRoomGeometry" class="button secondary full" type="button">Odaları ve kolon görünümünü uygula</button><div id="roomGeometryReport" role="status" aria-live="polite"></div>';
  const anchor = document.getElementById('cornerNichePanel') || document.getElementById('surveyReviewPanel');
  if (anchor) anchor.after(panel); else document.getElementById('measurePanel').append(panel);
  function refresh() {
    const output = document.getElementById('roomGeometryReport'), rooms = roomPolygons(model), fmt = value => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(value);
    output.replaceChildren();
    for (const room of rooms) { const row = document.createElement('p'); row.textContent = (room.code ? room.code + ' · ' : '') + room.label + ' · ' + (room.dimensionsConfirmed === false ? '≈' : '') + fmt(room.w) + ' × ' + fmt(room.h) + ' cm' + (Math.abs(room.rotation % 180) > .01 ? ' · ' + fmt(room.rotation) + '°' : ''); output.append(row); }
    for (const column of [...(model.objects || []).filter(item => item.type === 'column' && item.code), ...structuralColumnPolygons(model)]) { const row = document.createElement('p'); row.textContent = (column.code || '') + ' · ' + (column.label || 'Kolon'); output.append(row); }
    if (rooms.length) { const note = document.createElement('p'); note.className = 'room-geometry-note'; note.textContent = 'Oda ölçüleri korunuyor. Duvarlara birleşimleri yerinde kılavuzlarla kontrol edilebilir.'; output.append(note); }
  }
  document.getElementById('applyRoomGeometry').addEventListener('click', () => {
    try {
      const next = convertRoomMarkers(model);
      next.spaceSettings = { ...(next.spaceSettings || {}), wallThicknessCm: 12 };
      next.wallDisplay = { ...(next.wallDisplay || {}), enabled: true, outward: true, hatch: true, thicknessConfirmed: true };
      const valid = validateState(next);
      if (JSON.stringify(valid) === JSON.stringify(model)) return toast('Odalar ve kolon görünümü zaten uygulanmış.');
      commit(); model = valid; selected = null; changed(); toast('Odalar eklendi; yer işaretleri kaldırıldı. Gerçek kolonlar ve ana ölçüler korundu.');
    } catch (error) { toast(error.message); }
  });
  const previousPanels = renderPanels; renderPanels = function () { previousPanels(); refresh(); };
  globalThis.SOMASS_ROOMS = { ...api, refresh };
  refresh(); render();
})();
