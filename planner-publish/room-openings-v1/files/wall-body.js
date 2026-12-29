/* Wall coordinates are inside faces; visible thickness is derived outside them. */
(function () {
  'use strict';
  const EPS = 1e-7, copy = value => JSON.parse(JSON.stringify(value));
  const number = value => Number(String(value).trim().replace(',', '.'));
  const cross = (a, b) => a.x * b.y - a.y * b.x;
  const distance = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
  const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  const xml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  function getThickness(plan) {
    const thickness = number(plan.spaceSettings?.wallThicknessCm ?? 12);
    if (!Number.isFinite(thickness) || thickness < 1 || thickness > 100) throw Error('Duvar kalınlığı 1 ile 100 cm arasında olmalı.');
    return thickness;
  }
  function validateWallBodies(plan) {
    getThickness(plan);
    const display = plan.wallDisplay;
    if (display !== undefined && (!display || typeof display !== 'object' || Array.isArray(display))) throw Error('Duvar gösterim ayarları geçersiz.');
    for (const key of ['enabled', 'outward', 'hatch', 'thicknessConfirmed']) if (display?.[key] !== undefined && typeof display[key] !== 'boolean') throw Error('Duvar gösterim ayarlarını kontrol et.');
    return plan;
  }
  function collectWalls(plan, supplied) {
    if (Array.isArray(supplied)) return supplied;
    const main = globalThis.SOMASS_CORNER_DETAILS?.effectiveWalls ? globalThis.SOMASS_CORNER_DETAILS.effectiveWalls(plan) : plan.walls || [];
    const rooms = globalThis.SOMASS_ROOMS?.roomWalls ? globalThis.SOMASS_ROOMS.roomWalls(plan) : [];
    return [...main, ...rooms];
  }
  function polygonArea(points) { return points.reduce((sum, p, i) => sum + cross(p, points[(i + 1) % points.length]), 0) / 2; }
  function loopEdges(walls) {
    if (!walls.length) return [];
    const remaining = new Set(walls), loops = [];
    while (remaining.size) {
      const first = remaining.values().next().value;
      remaining.delete(first);
      const path = [{ wall: first, forward: true }], start = first.a;
      let cursor = first.b, closed = distance(cursor, start) < .01;
      while (!closed && path.length <= walls.length) {
        const choices = [...remaining].filter(w => distance(w.a, cursor) < .01 || distance(w.b, cursor) < .01);
        if (choices.length !== 1) break;
        const wall = choices[0], forward = distance(wall.a, cursor) < .01;
        remaining.delete(wall); path.push({ wall, forward }); cursor = forward ? wall.b : wall.a;
        closed = distance(cursor, start) < .01;
      }
      if (closed && path.length >= 3) loops.push(path);
    }
    return loops;
  }
  function buildContext(plan, supplied) {
    const walls = collectWalls(plan, supplied), byId = new Map(walls.map(w => [w.id, w])), groups = new Map();
    for (const wall of walls) { const key = wall.roomId || (wall.floorBoundary === false ? '__internal-' + wall.id : '__main'); if (!groups.has(key)) groups.set(key, []); groups.get(key).push(wall); }
    const membership = new Map();
    for (const list of groups.values()) for (const path of loopEdges(list)) {
      const points = path.map(item => item.forward ? item.wall.a : item.wall.b), sign = polygonArea(points) >= 0 ? 1 : -1;
      path.forEach((item, i) => membership.set(item.wall.id, { interiorSign: sign * (item.forward ? 1 : -1), prev: path[(i + path.length - 1) % path.length].wall, next: path[(i + 1) % path.length].wall }));
    }
    return { plan, walls, byId, membership, thickness: getThickness(plan), outward: plan.wallDisplay?.enabled === true && plan.wallDisplay?.outward !== false };
  }
  function sectionFor(wall, context) {
    const dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y, length = Math.hypot(dx, dy);
    if (!finitePoint(wall.a) || !finitePoint(wall.b) || length < EPS) throw Error('Duvarın başlangıç ve bitişini kontrol et.');
    let interiorSign = context.membership.get(wall.id)?.interiorSign;
    if (!interiorSign) {
      const points = context.walls.filter(w => !w.roomId).flatMap(w => [w.a, w.b]);
      const center = points.length ? { x: points.reduce((n, p) => n + p.x, 0) / points.length, y: points.reduce((n, p) => n + p.y, 0) / points.length } : { x: 0, y: 0 };
      interiorSign = cross({ x: dx, y: dy }, { x: center.x - wall.a.x, y: center.y - wall.a.y }) >= 0 ? 1 : -1;
    }
    const outwardSign = -interiorSign, depth = context.thickness;
    const innerOffset = context.outward ? 0 : -outwardSign * depth / 2, outerOffset = outwardSign * (context.outward ? depth : depth / 2);
    return { wall, ux: dx / length, uy: dy / length, length, depth, thicknessCm: depth, minOffset: Math.min(innerOffset, outerOffset), maxOffset: Math.max(innerOffset, outerOffset), innerOffset, outerOffset, centerOffset: (innerOffset + outerOffset) / 2, interiorSign, outwardSign, mode: context.outward ? 'outward' : 'centered' };
  }
  function wallSection(plan, wallId, supplied) {
    const context = buildContext(plan, supplied), wall = context.byId.get(wallId);
    return wall ? sectionFor(wall, context) : null;
  }
  function subtract(intervals, cutStart, cutEnd) {
    const result = [];
    for (const span of intervals) {
      if (cutEnd <= span.start + EPS || cutStart >= span.end - EPS) { result.push(span); continue; }
      if (cutStart > span.start + EPS) result.push({ start: span.start, end: Math.min(span.end, cutStart) });
      if (cutEnd < span.end - EPS) result.push({ start: Math.max(span.start, cutEnd), end: span.end });
    }
    return result;
  }
  function projectedOverlap(section, other, maxGap) {
    const dx = other.b.x - other.a.x, dy = other.b.y - other.a.y, length = Math.hypot(dx, dy);
    if (!length || Math.abs(cross({ x: section.ux, y: section.uy }, { x: dx / length, y: dy / length })) > .035) return null;
    const t = p => (p.x - section.wall.a.x) * section.ux + (p.y - section.wall.a.y) * section.uy;
    const a = t(other.a), b = t(other.b), start = Math.max(0, Math.min(a, b)), end = Math.min(section.length, Math.max(a, b));
    if (end - start <= .01 || Math.abs(b - a) < EPS) return null;
    // A long surveyed host may be slightly angled relative to its short room
    // edge.  Only their common span determines whether the two walls coincide.
    const at = along => { const ratio = (along - a) / (b - a); return { x: other.a.x + dx * ratio, y: other.a.y + dy * ratio }; };
    const away = p => Math.abs(cross({ x: section.ux, y: section.uy }, { x: p.x - section.wall.a.x, y: p.y - section.wall.a.y }));
    return Math.max(away(at(start)), away(at(end))) <= maxGap + EPS ? { start, end } : null;
  }
  function intervalsFor(plan, wall, context) {
    if (wall.kind === 'passage') return [];
    const section = sectionFor(wall, context), geometryOffset = wall.geometryOffsetStartCm || 0;
    let intervals = [{ start: 0, end: section.length }];
    const openings = (plan.openings || []).filter(o => o.wallId === wall.id);
    if (wall.material === 'glass' && !openings.length) return [];
    for (const opening of openings) intervals = subtract(intervals, Math.max(0, opening.offset - geometryOffset), Math.min(section.length, opening.offset + opening.width - geometryOffset));
    for (const [start, end] of globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts?.(plan, wall.id, wall) || []) intervals = subtract(intervals, start, end);
    if (wall.roomId) {
      const hostIds = new Set([...(wall.hostWallIds || []), wall.sharedWallId].filter(Boolean));
      for (const other of context.walls.filter(item => !item.roomId && hostIds.has(item.id))) {
        const hostSection = sectionFor(other, context);
        const opposed = section.outwardSign * hostSection.outwardSign * (section.ux * hostSection.ux + section.uy * hostSection.uy) < -.9;
        // Explicitly linked, facing room/host walls represent one partition.
        // Their outward bodies can overlap across up to both wall thicknesses;
        // keeping the second body would refill the host's door openings.
        const reach = opposed ? (section.depth + hostSection.depth) * (context.outward ? 1 : .5) : 0;
        const overlap = projectedOverlap(section, other, Math.max(context.thickness + 3, reach));
        if (overlap) intervals = subtract(intervals, overlap.start, overlap.end);
      }
      // A room partition is drawn once, from the first room's inside face.
      const position = context.walls.indexOf(wall);
      for (const other of context.walls.slice(0, position).filter(item => item.roomId && item.roomId !== wall.roomId)) {
        const otherSection = sectionFor(other, context);
        if (section.outwardSign * otherSection.outwardSign * (section.ux * otherSection.ux + section.uy * otherSection.uy) > -.9) continue;
        const overlap = projectedOverlap(section, other, context.thickness + 3);
        if (overlap) intervals = subtract(intervals, overlap.start, overlap.end);
      }
    }
    return intervals.filter(span => span.end - span.start > .01);
  }
  function solidWallIntervals(plan, wallId, supplied) {
    const context = buildContext(plan, supplied), wall = context.byId.get(wallId);
    return wall ? intervalsFor(plan, wall, context) : [];
  }
  function linePoint(section, along, offset) { return { x: section.wall.a.x + section.ux * along - section.uy * offset, y: section.wall.a.y + section.uy * along + section.ux * offset }; }
  function joinedPoint(section, end, semanticFace, context) {
    const along = end === 'a' ? 0 : section.length, offset = semanticFace === 'outer' ? section.outerOffset : section.innerOffset;
    const ordinary = linePoint(section, along, offset);
    if (Math.abs(offset) < EPS) return ordinary;
    const member = context.membership.get(section.wall.id); if (!member) return ordinary;
    const endpoint = section.wall[end], neighbor = [member.prev, member.next].find(w => distance(w.a, endpoint) < .01 || distance(w.b, endpoint) < .01);
    if (!neighbor) return ordinary;
    const neighborAlong = distance(neighbor.a, endpoint) < .01 ? 0 : distance(neighbor.a, neighbor.b);
    if (globalThis.SOMASS_ROOM_WALL_EDIT?.isOffsetVisible?.(context.plan, neighbor.id, neighborAlong) === false) return ordinary;
    const other = sectionFor(neighbor, context), otherOffset = semanticFace === 'outer' ? other.outerOffset : other.innerOffset;
    const q = { x: endpoint.x - other.uy * otherOffset, y: endpoint.y + other.ux * otherOffset }, u = { x: section.ux, y: section.uy }, v = { x: other.ux, y: other.uy };
    const denominator = cross(u, v); if (Math.abs(denominator) < EPS) return ordinary;
    const t = cross({ x: q.x - ordinary.x, y: q.y - ordinary.y }, v) / denominator;
    const result = { x: ordinary.x + u.x * t, y: ordinary.y + u.y * t };
    return finitePoint(result) && distance(result, endpoint) <= context.thickness * 4 ? result : ordinary;
  }
  function wallBodies(plan, supplied) {
    const context = buildContext(plan, supplied), bodies = [];
    for (const wall of context.walls) {
      const section = sectionFor(wall, context);
      for (const interval of intervalsFor(plan, wall, context)) {
        const startAtEdge = interval.start < EPS, endAtEdge = interval.end > section.length - EPS;
        const points = [startAtEdge ? joinedPoint(section, 'a', 'inner', context) : linePoint(section, interval.start, section.innerOffset), endAtEdge ? joinedPoint(section, 'b', 'inner', context) : linePoint(section, interval.end, section.innerOffset), endAtEdge ? joinedPoint(section, 'b', 'outer', context) : linePoint(section, interval.end, section.outerOffset), startAtEdge ? joinedPoint(section, 'a', 'outer', context) : linePoint(section, interval.start, section.outerOffset)];
        if (points.every(finitePoint)) bodies.push({ wallId: wall.id, wall, section, interval: { ...interval }, points, ...(wall.roomId ? { roomId: wall.roomId } : {}) });
      }
    }
    // Local face details add finished volume without moving surveyed wall datums.
    for (const body of globalThis.SOMASS_WALL_FACE_DETAILS?.bodies?.(plan, context.walls) || []) {
      const cuts = globalThis.SOMASS_ROOM_WALL_EDIT?.getCuts?.(plan, body.wallId, body.wall) || [];
      if (!cuts.length) { bodies.push(body); continue; }
      const section = body.section, spans = globalThis.SOMASS_ROOM_WALL_EDIT.clipIntervals(plan, body.wallId, [body.interval], body.wall);
      for (const interval of spans) {
        const along = point => (point.x - section.wall.a.x) * section.ux + (point.y - section.wall.a.y) * section.uy;
        const clip = (points, limit, lower) => {
          const result = [];
          for (let i = 0; i < points.length; i++) {
            const a = points[i], b = points[(i + 1) % points.length], av = along(a), bv = along(b), ai = lower ? av >= limit - EPS : av <= limit + EPS, bi = lower ? bv >= limit - EPS : bv <= limit + EPS;
            if (ai) result.push(a);
            if (ai !== bi && Math.abs(bv - av) > EPS) { const t = (limit - av) / (bv - av); result.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t }); }
          }
          return result;
        };
        const points = clip(clip(body.points, interval.start, true), interval.end, false);
        if (points.length >= 3) bodies.push({ ...body, interval, points });
      }
    }
    return bodies;
  }
  function drawingBodies(plan) {
    const physical = wallBodies(plan), bodies = physical.map(body => ({ ...body, points: body.points.map(point => ({ ...point })) }));
    // Approximate room markers can leave sub-centimetre seams at an explicit
    // host continuation. Weld only the screen fill; datums and 3B bodies stay exact.
    if (plan.wallDisplay?.enabled === true && plan.wallDisplay?.outward !== false) {
      for (const continuation of physical.filter(body => body.roomId)) {
        const room = (plan.rooms || []).find(room => room.id === continuation.roomId);
        if (room?.placementConfirmed === true) continue;
        const roomSection = continuation.section, hostIds = new Set([...(continuation.wall.hostWallIds || []), continuation.wall.sharedWallId].filter(Boolean));
        const ends = [linePoint(roomSection, continuation.interval.start, roomSection.innerOffset), linePoint(roomSection, continuation.interval.end, roomSection.innerOffset)];
        for (const body of bodies.filter(body => !body.roomId && hostIds.has(body.wallId))) {
          const section = body.section, dot = section.ux * roomSection.ux + section.uy * roomSection.uy;
          if (Math.abs(section.ux * roomSection.uy - section.uy * roomSection.ux) > .001 || section.outwardSign * roomSection.outwardSign * dot > -.99) continue;
          const projected = ends.map(point => ({ point, t: (point.x - section.wall.a.x) * section.ux + (point.y - section.wall.a.y) * section.uy })).sort((a,b) => a.t - b.t);
          let attachment = null, at = '';
          if (Math.abs(projected[0].t - section.length) <= 1 && projected[1].t > section.length + 1 && body.interval.end >= section.length - .01) { attachment = projected[0].point; at = 'b'; }
          else if (Math.abs(projected[1].t) <= 1 && projected[0].t < -1 && body.interval.start <= .01) { attachment = projected[1].point; at = 'a'; }
          if (!attachment) continue;
          const normal = -(attachment.x - section.wall.a.x) * section.uy + (attachment.y - section.wall.a.y) * section.ux, shift = normal - section.outerOffset;
          if (Math.abs(shift) < .001 || Math.abs(shift) > 1 || body.drawingJoin) continue;
          // Translate the outer face parallel to itself: the surveyed wall angle
          // is preserved, and the room's existing floor edge is not pulled away.
          for (const index of [2,3]) { body.points[index].x -= section.uy * shift; body.points[index].y += section.ux * shift; }
          body.drawingJoin = { roomWallId: continuation.wallId, hostWallId: body.wallId, at, normalShiftCm: shift };
        }
      }
    }
    for (const column of globalThis.SOMASS_ROOMS?.structuralColumnFootprints?.(plan) || []) bodies.push({ wallId: column.id, structuralColumnId: column.id, wall: { id: column.id, material: 'wall' }, points: column.points.map(point => ({ ...point })) });
    return [...bodies, ...structuralJoinBridges(bodies, plan), ...(globalThis.SOMASS_WALL_CLAD?.footprints?.(plan) || [])];
  }
  function structuralJoinBridges(bodies, plan) {
    const bridges = [], columns = bodies.filter(body => body.structuralColumnId), roomBodies = bodies.filter(body => body.roomId && !(plan.rooms || []).some(room => room.id === body.roomId && room.placementConfirmed === true));
    function inside(point, polygon) {
      let result = false;
      for (let i=0,j=polygon.length-1;i<polygon.length;j=i++) { const a=polygon[i],b=polygon[j]; if ((a.y>point.y)!==(b.y>point.y) && point.x < (b.x-a.x)*(point.y-a.y)/(b.y-a.y)+a.x) result=!result; }
      return result;
    }
    for (const column of columns) for (let i=0;i<column.points.length;i++) {
      const a=column.points[i],b=column.points[(i+1)%column.points.length],length=distance(a,b); if (length<=1) continue;
      const ux=(b.x-a.x)/length,uy=(b.y-a.y)/length,nx=-uy,ny=ux;
      for (const room of roomBodies) {
        // Only a room body's outside edge can close a seam beside the column.
        const c=room.points[2],d=room.points[3],otherLength=distance(c,d); if (otherLength<=1) continue;
        if (Math.abs(ux*(d.y-c.y)/otherLength-uy*(d.x-c.x)/otherLength)>.02) continue;
        const tc=(c.x-a.x)*ux+(c.y-a.y)*uy,td=(d.x-a.x)*ux+(d.y-a.y)*uy;
        const lo=Math.max(0,Math.min(tc,td)),hi=Math.min(length,Math.max(tc,td)); if (hi-lo<=1 || Math.abs(td-tc)<EPS) continue;
        const at=t=>({x:a.x+ux*t,y:a.y+uy*t}),otherAt=t=>{const ratio=(t-tc)/(td-tc);return{x:c.x+(d.x-c.x)*ratio,y:c.y+(d.y-c.y)*ratio};};
        const one=at(lo),two=at(hi),three=otherAt(hi),four=otherAt(lo);
        const gapA=(four.x-one.x)*nx+(four.y-one.y)*ny,gapB=(three.x-two.x)*nx+(three.y-two.y)*ny;
        if (Math.max(Math.abs(gapA),Math.abs(gapB))>1 || gapA*gapB<0 || Math.max(Math.abs(gapA),Math.abs(gapB))<.001) continue;
        const mid={x:(one.x+two.x+three.x+four.x)/4,y:(one.y+two.y+three.y+four.y)/4};
        if (inside(mid,column.points)||inside(mid,room.points)) continue;
        const points=[one,two,three,four];if(Math.abs(polygonArea(points))<.001)continue;
        bridges.push({wallId:column.wallId+'-drawing-join-'+bridges.length,wall:{material:'wall'},points,drawingBridge:{structuralColumnId:column.structuralColumnId,roomWallId:room.wallId,gapStartCm:Math.abs(gapA),gapEndCm:Math.abs(gapB)}});
      }
    }
    return bridges;
  }
  function unionBoundarySegments(polygons) {
    const shapes = polygons.map(value => Array.isArray(value) ? value : value.points).filter(points => Array.isArray(points) && points.length >= 3);
    if (shapes.some(points => points.some(p => !finitePoint(p)))) throw Error('Duvar birleşiminin noktaları geçersiz.');
    if (!shapes.length) return [];
    const points = shapes.flat(), magnitude = Math.max(1, ...points.flatMap(p => [Math.abs(p.x), Math.abs(p.y)]));
    const tolerance = Math.max(1e-8, magnitude * Number.EPSILON * 64), edges = [];
    for (const polygon of shapes) for (let i = 0; i < polygon.length; i++) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length], length = distance(a, b);
      if (length > tolerance) edges.push({ a, b, r: { x: b.x - a.x, y: b.y - a.y }, length, cuts: [0, 1] });
    }
    const addCut = (edge, value) => { if (value >= -tolerance / edge.length && value <= 1 + tolerance / edge.length) edge.cuts.push(Math.max(0, Math.min(1, value))); };
    for (let i = 0; i < edges.length; i++) for (let j = i + 1; j < edges.length; j++) {
      const one = edges[i], two = edges[j], delta = { x: two.a.x - one.a.x, y: two.a.y - one.a.y }, denominator = cross(one.r, two.r);
      if (Math.abs(denominator) > tolerance * Math.max(one.length, two.length)) {
        const t = cross(delta, two.r) / denominator, u = cross(delta, one.r) / denominator;
        if (t >= -tolerance / one.length && t <= 1 + tolerance / one.length && u >= -tolerance / two.length && u <= 1 + tolerance / two.length) { addCut(one, t); addCut(two, u); }
      } else if (Math.abs(cross(delta, one.r)) <= tolerance * one.length) {
        const project = (edge, p) => ((p.x - edge.a.x) * edge.r.x + (p.y - edge.a.y) * edge.r.y) / (edge.length * edge.length);
        addCut(one, project(one, two.a)); addCut(one, project(one, two.b));
        addCut(two, project(two, one.a)); addCut(two, project(two, one.b));
      }
    }
    function insidePolygon(point, polygon) {
      let inside = false;
      for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
        const a = polygon[i], b = polygon[j];
        if ((a.y > point.y) !== (b.y > point.y) && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
      }
      return inside;
    }
    const inUnion = point => shapes.some(polygon => insidePolygon(point, polygon)), result = [], seen = new Set();
    const quantum = Math.max(1e-7, tolerance * 8), key = p => `${Math.round(p.x / quantum)},${Math.round(p.y / quantum)}`;
    for (const edge of edges) {
      const cuts = edge.cuts.sort((a, b) => a - b).filter((value, i, values) => !i || (value - values[i - 1]) * edge.length > tolerance);
      for (let i = 0; i < cuts.length - 1; i++) {
        const lo = cuts[i], hi = cuts[i + 1], length = (hi - lo) * edge.length; if (length <= tolerance) continue;
        const at = t => ({ x: edge.a.x + edge.r.x * t, y: edge.a.y + edge.r.y * t });
        const a = at(lo), b = at(hi), mid = at((lo + hi) / 2), probe = Math.min(length * .1, Math.max(1e-6, tolerance * 32));
        const nx = -edge.r.y / edge.length * probe, ny = edge.r.x / edge.length * probe;
        const left = inUnion({ x: mid.x + nx, y: mid.y + ny }), right = inUnion({ x: mid.x - nx, y: mid.y - ny });
        if (left === right) continue;
        const from = left ? a : b, to = left ? b : a, one = key(from), two = key(to), signature = one < two ? one + '|' + two : two + '|' + one;
        if (!seen.has(signature)) { seen.add(signature); result.push({ a: from, b: to }); }
      }
    }
    return result;
  }
  const renderGeometryCache = new Map();
  function unionRenderGeometry(bodies) {
    const signature = JSON.stringify(bodies.map(body => [body.wall.material || '', body.points]));
    if (renderGeometryCache.has(signature)) return renderGeometryCache.get(signature);
    const polygonPath = polygons => polygons.map(points => {
      const normalized = polygonArea(points) < 0 ? [...points].reverse() : points;
      return 'M' + normalized.map(p => `${p.x} ${p.y}`).join('L') + 'Z';
    }).join('');
    const polygons = bodies.map(body => body.points), points = polygons.flat(), boards = bodies.filter(body => body.wall.material === 'plasterboard').map(body => body.points);
    const boundary = unionBoundarySegments(polygons);
    const geometry = { path: polygonPath(polygons), boardPath: polygonPath(boards), outline: boundary.map(edge => `M${edge.a.x} ${edge.a.y}L${edge.b.x} ${edge.b.y}`).join(''), minX: points.length ? Math.min(...points.map(p => p.x)) : 0, minY: points.length ? Math.min(...points.map(p => p.y)) : 0, maxX: points.length ? Math.max(...points.map(p => p.x)) : 0, maxY: points.length ? Math.max(...points.map(p => p.y)) : 0 };
    if (renderGeometryCache.size >= 4) renderGeometryCache.delete(renderGeometryCache.keys().next().value);
    renderGeometryCache.set(signature, geometry); return geometry;
  }
  function renderSvg(plan, k = 1, printing = false) {
    if (plan.wallDisplay?.enabled !== true) return '';
    const bodies = drawingBodies(plan), geometry = unionRenderGeometry(bodies), hatch = plan.wallDisplay.hatch !== false;
    const pattern = 'somass-wall-body-hatch', stroke = printing ? '#697161' : '#7f8975', clip = 'somass-wall-union-clip', boardClip = 'somass-wall-board-union-clip';
    const rect = `x="${geometry.minX}" y="${geometry.minY}" width="${geometry.maxX - geometry.minX}" height="${geometry.maxY - geometry.minY}"`;
    let svg = `<defs><pattern id="${pattern}" width="5" height="5" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><line x1="0" y1="0" x2="0" y2="5" stroke="${stroke}" stroke-width="${.4 * k}"/></pattern><pattern id="somass-wall-board-hatch" width="7" height="7" patternUnits="userSpaceOnUse" patternTransform="rotate(-45)"><path d="M0 0V7M1.5 0V7" fill="none" stroke="#978d79" stroke-width="${.3 * k}"/></pattern><clipPath id="${clip}" clipPathUnits="userSpaceOnUse"><path d="${geometry.path}" clip-rule="nonzero"/></clipPath>${geometry.boardPath ? `<clipPath id="${boardClip}" clipPathUnits="userSpaceOnUse"><path d="${geometry.boardPath}" clip-rule="nonzero"/></clipPath>` : ''}</defs><g id="wallBodiesLayer" class="wall-body-layer">`;
    svg += `<path class="wall-union-fill" d="${geometry.path}" fill="${printing ? '#f1f1ec' : '#e0e3d8'}" fill-rule="nonzero" stroke="none" pointer-events="none"/>`;
    if (hatch) svg += `<rect class="wall-union-hatch" ${rect} fill="url(#${pattern})" clip-path="url(#${clip})" pointer-events="none"/>`;
    if (geometry.boardPath) {
      svg += `<path class="wall-board-union-fill" d="${geometry.boardPath}" fill="#eee9df" fill-rule="nonzero" stroke="none" pointer-events="none"/>`;
      if (hatch) svg += `<rect class="wall-board-union-hatch" ${rect} fill="url(#somass-wall-board-hatch)" clip-path="url(#${boardClip})" pointer-events="none"/>`;
    }
    svg += `<path class="wall-union-outline" d="${geometry.outline}" fill="none" stroke="${stroke}" stroke-width="${.7 * k}" stroke-linecap="round" stroke-linejoin="round" pointer-events="none"/>`;
    for (const body of bodies) if (!body.drawingBridge) svg += `<polygon class="wall-body-hit" data-wall-body="${xml(body.wallId)}"${body.structuralColumnId ? ` data-structural-column="${xml(body.structuralColumnId)}"` : ` data-id="${xml(body.wallId)}"${body.roomId ? ` data-room-id="${xml(body.roomId)}"` : ''}`} points="${body.points.map(p => `${p.x},${p.y}`).join(' ')}" fill="transparent" stroke="none" pointer-events="${body.structuralColumnId ? 'none' : 'all'}"/>`;
    return svg + '</g>';
  }
  function applyWallDisplay(plan, thicknessCm, values = {}) {
    const next = copy(plan), thickness = number(thicknessCm);
    next.spaceSettings = { ...(next.spaceSettings || {}), wallThicknessCm: thickness, wallThicknessConfirmed: true };
    next.wallDisplay = { ...(next.wallDisplay || {}), enabled: values.enabled !== false, outward: true, hatch: values.hatch !== false, thicknessConfirmed: true };
    return validateWallBodies(next);
  }
  const api = { getThickness, collectWalls, wallSection, solidWallIntervals, wallBodies, drawingBodies, unionBoundarySegments, renderSvg, validateWallBodies, applyWallDisplay };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.SOMASS_WALL_BODY = api;
  if (!globalThis.document) return;
  const panel = document.createElement('section'); panel.id = 'wallBodyPanel'; panel.className = 'wall-body-panel';
  panel.innerHTML = '<details><summary>Duvar kalınlığı ve tarama</summary><form id="wallBodyForm"><label>Duvar kalınlığı <span>cm</span><input id="wallBodyThickness" inputmode="decimal" value="12" aria-label="Dışa doğru duvar kalınlığı, santimetre"></label><label class="wall-body-check"><input id="showWallBodies" type="checkbox" checked> Duvar kalınlığını göster</label><label class="wall-body-check"><input id="hatchWallBodies" type="checkbox" checked> Kesitleri tara</label><button id="applyWallBodies" type="submit" class="button secondary full">Dışa doğru uygula</button></form><p id="wallBodyStatus" role="status"></p></details>';
  const anchor = document.getElementById('roomGeometryPanel') || document.getElementById('cornerNichePanel') || document.getElementById('surveyReviewPanel');
  if (anchor) anchor.after(panel); else document.getElementById('measurePanel').append(panel);
  function refresh() {
    const thickness = getThickness(model), input = document.getElementById('wallBodyThickness');
    if (document.activeElement !== input) input.value = String(thickness).replace('.', ',');
    document.getElementById('showWallBodies').checked = model.wallDisplay?.enabled !== false;
    document.getElementById('hatchWallBodies').checked = model.wallDisplay?.hatch !== false;
    document.getElementById('wallBodyStatus').textContent = model.wallDisplay?.enabled === true ? `${new Intl.NumberFormat('tr-TR').format(thickness)} cm dışa doğru. İç ölçüler ve kapı açıklıkları korunuyor.` : 'İç ölçü çizgileri yerinde kalır; duvar kalınlığı dışa doğru eklenir.';
  }
  document.getElementById('wallBodyForm').addEventListener('submit', event => {
    event.preventDefault();
    try {
      const next = validateState(applyWallDisplay(model, document.getElementById('wallBodyThickness').value, { enabled: document.getElementById('showWallBodies').checked, hatch: document.getElementById('hatchWallBodies').checked }));
      if (JSON.stringify(next) !== JSON.stringify(model)) { commit(); model = next; changed(); }
      toast('Duvar kalınlığı dışa doğru uygulandı; iç ölçüler korundu.');
    } catch (error) { toast(error.message); }
  });
  const previousPanels = renderPanels; renderPanels = function () { previousPanels(); refresh(); };
  globalThis.SOMASS_WALL_BODY = { ...api, refresh }; refresh();
})();
