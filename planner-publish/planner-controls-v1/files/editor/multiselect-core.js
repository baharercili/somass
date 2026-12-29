/* Pure measured geometry and plan translation for temporary multi-selection. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.SOMASS_MULTI_CORE = api;
})(typeof globalThis === 'undefined' ? this : globalThis, function () {
  'use strict';
  const round = value => Math.round(value * 1000) / 1000;
  const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const nativePoint = p => finitePoint(p) && Math.abs(p.x) <= 1e7 && Math.abs(p.y) <= 1e7;
  const fail = message => { throw Error(message); };

  function movable(object, decor) {
    return !!object && object.type === 'furniture' && !object.wallAnchor && !object.columnAnchor && !decor?.mounted?.(object);
  }

  function footprint(object, plan, decor) {
    if (!object || !finitePoint(object)) return fail('Öğenin konumu okunamadı.');
    let points;
    if (decor?.isElement?.(object) && typeof decor.footprint === 'function') points = decor.footprint(object, plan);
    else {
      if (![object.w, object.h, object.rotation].every(Number.isFinite) || object.w <= 0 || object.h <= 0) return fail('Öğenin ölçüleri okunamadı.');
      const angle = object.rotation * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle);
      points = [[-object.w/2,-object.h/2],[object.w/2,-object.h/2],[object.w/2,object.h/2],[-object.w/2,object.h/2]]
        .map(([x,y]) => ({ x: object.x+x*c-y*s, y: object.y+x*s+y*c }));
    }
    if (!Array.isArray(points) || points.length < 3 || !points.every(finitePoint)) return fail('Öğenin plan görünüşü okunamadı.');
    return points.map(p => ({x:p.x,y:p.y}));
  }

  function rectangle(value) {
    if (!value || typeof value !== 'object') return fail('Seçim alanı geçersiz.');
    const x1 = value.minX ?? value.x1, y1 = value.minY ?? value.y1;
    const x2 = value.maxX ?? value.x2, y2 = value.maxY ?? value.y2;
    if (![x1,y1,x2,y2].every(Number.isFinite)) return fail('Seçim alanı geçersiz.');
    return {minX:Math.min(x1,x2),minY:Math.min(y1,y2),maxX:Math.max(x1,x2),maxY:Math.max(y1,y2)};
  }

  function inRect(object, rect, plan, decor) {
    const box = rectangle(rect), tolerance = 1e-7;
    return footprint(object,plan,decor).every(p => p.x >= box.minX-tolerance && p.x <= box.maxX+tolerance && p.y >= box.minY-tolerance && p.y <= box.maxY+tolerance);
  }

  function selection(plan, ids, requireNonempty) {
    if (!plan || !Array.isArray(plan.objects)) return fail('Plan öğeleri okunamadı.');
    if (!Array.isArray(ids) && !(ids instanceof Set)) return fail('Taşınacak öğeleri seç.');
    const chosen = Array.from(ids);
    if (requireNonempty && !chosen.length) return fail('Taşınacak öğeleri seç.');
    if (new Set(chosen).size !== chosen.length || chosen.some(id => typeof id !== 'string' || !id)) return fail('Seçili öğe kimlikleri geçersiz.');
    const objects = new Map(plan.objects.map(o => [o.id,o]));
    const result = chosen.map(id => objects.get(id));
    if (result.some(o => !o)) return fail('Seçili öğelerden biri artık planda bulunmuyor.');
    return result;
  }

  function bounds(plan, ids, decor) {
    const objects = selection(plan,ids,false);
    if (!objects.length) return null;
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity;
    for (const object of objects) for (const point of footprint(object,plan,decor)) {
      minX=Math.min(minX,point.x);minY=Math.min(minY,point.y);maxX=Math.max(maxX,point.x);maxY=Math.max(maxY,point.y);
    }
    return {minX,minY,maxX,maxY,width:maxX-minX,height:maxY-minY,center:{x:(minX+maxX)/2,y:(minY+maxY)/2}};
  }

  function translate(plan, ids, dx, dy, decor) {
    const selected = selection(plan,ids,true);
    if (![dx,dy].every(Number.isFinite)) return fail('Taşıma mesafesini kontrol et.');
    if (selected.some(o => !movable(o,decor))) return fail('Duvara veya kolona bağlı öğeler topluca taşınamaz.');
    const positions = new Map();
    for (const object of selected) {
      if (!nativePoint(object)) return fail('Öğenin konumunu kontrol et.');
      const point = {x:round(object.x+dx),y:round(object.y+dy)};
      if (!nativePoint(point)) return fail('Taşıma mesafesi plan sınırını aşıyor.');
      positions.set(object.id,point);
    }
    // One immutable plan copy; all checks above precede any draft changes.
    const next = JSON.parse(JSON.stringify(plan));
    for (const object of next.objects) if (positions.has(object.id)) Object.assign(object,positions.get(object.id));
    const movedPartitions = new Set(selected.filter(o=>o.kind==='partition').map(o=>o.id));
    if (movedPartitions.size && decor?.resolve) {
      for (const object of next.objects) {
        if (object.wallAnchor && movedPartitions.has(object.wallAnchor.wallId) && decor.isElement?.(object)) Object.assign(object,decor.resolve(object,next));
      }
    }
    return next;
  }

  function rotate(plan, ids, degrees, decor, pivot) {
    const selected = selection(plan,ids,true);
    if (!Number.isFinite(degrees) || Math.abs(degrees) > 360000) return fail('Döndürme açısını kontrol et.');
    if (selected.some(o => !movable(o,decor))) return fail('Duvara veya kolona bağlı öğeler topluca döndürülemez.');
    const center = pivot === undefined ? bounds(plan,ids,decor).center : pivot;
    if (!nativePoint(center)) return fail('Döndürme merkezini kontrol et.');
    for (const object of selected) if (!nativePoint(object) || !Number.isFinite(object.rotation)) return fail('Öğenin konumunu ve açısını kontrol et.');
    const delta = degrees % 360, angle = delta * Math.PI / 180, c = Math.cos(angle), s = Math.sin(angle), poses = new Map();
    if (!delta) return JSON.parse(JSON.stringify(plan));
    for (const object of selected) {
      const x = object.x-center.x, y = object.y-center.y;
      const pose = {x:round(center.x+x*c-y*s),y:round(center.y+x*s+y*c),rotation:((round(object.rotation+delta)%360)+360)%360};
      if (!nativePoint(pose)) return fail('Döndürme konumu plan sınırını aşıyor.');
      poses.set(object.id,pose);
    }
    const next = JSON.parse(JSON.stringify(plan));
    for (const object of next.objects) if (poses.has(object.id)) Object.assign(object,poses.get(object.id));
    const rotatedPartitions = new Set(selected.filter(o=>o.kind==='partition').map(o=>o.id));
    if (rotatedPartitions.size && decor?.resolve) for (const object of next.objects) {
      if (object.wallAnchor && rotatedPartitions.has(object.wallAnchor.wallId) && decor.isElement?.(object)) Object.assign(object,decor.resolve(object,next));
    }
    return next;
  }

  function commonDelta(raw, anchor, snapFn) {
    if (!finitePoint(raw) || !finitePoint(anchor)) return fail('Taşıma konumunu kontrol et.');
    const point = {x:anchor.x+raw.x,y:anchor.y+raw.y};
    const snapped = typeof snapFn === 'function' ? snapFn(point) : point;
    if (!finitePoint(snapped)) return fail('Taşıma konumunu kontrol et.');
    return {x:round(snapped.x-anchor.x),y:round(snapped.y-anchor.y)};
  }

  return {movable,footprint,inRect,translate,rotate,bounds,commonDelta};
});
