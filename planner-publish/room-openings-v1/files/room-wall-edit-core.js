/* Reversible full-height wall openings. Survey datums and attached records stay intact. */
(function () {
  'use strict';
  const EPS = 1e-6, copy = value => JSON.parse(JSON.stringify(value)), cache = new WeakMap();
  const distance = (a, b) => Math.hypot(b.x - a.x, b.y - a.y);
  const roomWalls = plan => globalThis.SOMASS_ROOMS?.roomWalls?.(plan) || [];
  const walls = plan => [...(plan.walls || []), ...roomWalls(plan)];
  function protectedIds(plan) {
    return new Set((plan.structuralColumns || []).flatMap(column => [...(column.wallIds || []), ...(column.anchors || []).map(anchor => anchor.wallId)]));
  }
  function canHandle(plan, id) {
    const wall = walls(plan).find(item => item.id === id);
    return !!wall && wall.kind !== 'passage' && !protectedIds(plan).has(id) && distance(wall.a, wall.b) > EPS;
  }
  function validate(plan) {
    for (const room of plan.rooms || []) if (room.openEdges !== undefined) {
      const count = room.points?.length || 4;
      if (!Array.isArray(room.openEdges) || room.openEdges.length > count || new Set(room.openEdges).size !== room.openEdges.length || room.openEdges.some(index => !Number.isInteger(index) || index < 0 || index >= count)) throw Error('Kaldırılan oda duvarlarını kontrol et.');
    }
    if (plan.wallEdits !== undefined) {
      const edits = plan.wallEdits;
      if (!edits || typeof edits !== 'object' || Array.isArray(edits) || !Array.isArray(edits.removedIds) || edits.removedIds.length > (plan.walls || []).length || new Set(edits.removedIds).size !== edits.removedIds.length || edits.removedIds.some(id => !(plan.walls || []).some(wall => wall.id === id) || !canHandle(plan, id))) throw Error('Kaldırılan duvar kayıtlarını kontrol et.');
    }
    return plan;
  }
  function merge(spans, length = Infinity) {
    const result = [];
    for (const [a, b] of spans.map(span => [Math.max(0, Math.min(...span)), Math.min(length, Math.max(...span))]).filter(span => span[1] - span[0] > EPS).sort((a, b) => a[0] - b[0])) {
      const previous = result[result.length - 1];
      if (previous && a <= previous[1] + EPS) previous[1] = Math.max(previous[1], b); else result.push([a, b]);
    }
    return result;
  }
  function section(plan, wall, all) {
    const resolved = globalThis.SOMASS_WALL_BODY?.wallSection?.(plan, wall.id, all);
    if (resolved) return resolved;
    const length = distance(wall.a, wall.b), depth = Number(plan.spaceSettings?.wallThicknessCm) || 12;
    return { wall, length, ux: (wall.b.x - wall.a.x) / length, uy: (wall.b.y - wall.a.y) / length, minOffset: -depth / 2, maxOffset: depth / 2 };
  }
  function projection(source, target) {
    const dot = source.ux * target.ux + source.uy * target.uy;
    if (Math.abs(source.ux * target.uy - source.uy * target.ux) > .035 || Math.abs(dot) < .99) return null;
    const along = point => (point.x - target.wall.a.x) * target.ux + (point.y - target.wall.a.y) * target.uy;
    const a = along(source.wall.a), b = along(source.wall.b), start = Math.max(0, Math.min(a, b)), end = Math.min(target.length, Math.max(a, b));
    if (end - start <= .01 || Math.abs(b - a) < EPS) return null;
    // The same partition may be represented by two opposing inside faces.
    // Match their physical thickness, not just nearby parallel datum lines.
    const gapAt = t => {
      const ratio = (t - a) / (b - a), point = { x: source.wall.a.x + (source.wall.b.x - source.wall.a.x) * ratio, y: source.wall.a.y + (source.wall.b.y - source.wall.a.y) * ratio };
      const normal = -(point.x - target.wall.a.x) * target.uy + (point.y - target.wall.a.y) * target.ux;
      const lo = normal + Math.min(source.minOffset * dot, source.maxOffset * dot), hi = normal + Math.max(source.minOffset * dot, source.maxOffset * dot);
      return Math.max(target.minOffset - hi, lo - target.maxOffset, 0);
    };
    return Math.max(gapAt(start), gapAt(end)) <= .8 ? [start, end] : null;
  }
  function build(plan) {
    const signature = JSON.stringify([plan.walls, plan.rooms, plan.structuralColumns, plan.wallEdits, plan.wallDisplay, plan.spaceSettings?.wallThicknessCm]);
    const previous = cache.get(plan); if (previous?.signature === signature) return previous;
    const all = walls(plan), byId = new Map(all.map(wall => [wall.id, wall])), cutIds = new Set(plan.wallEdits?.removedIds || []), cuts = new Map();
    for (const wall of all) if (wall.roomId && (plan.rooms || []).find(room => room.id === wall.roomId)?.openEdges?.includes(wall.roomEdgeIndex)) cutIds.add(wall.id);
    if (cutIds.size) {
      const sections = new Map(all.map(wall => [wall.id, section(plan, wall, all)]));
      for (const sourceId of cutIds) {
        const source = sections.get(sourceId); if (!source) continue;
        for (const wall of all) {
          if (wall.kind === 'passage' || protectedIds(plan).has(wall.id)) continue;
          const target = sections.get(wall.id), span = sourceId === wall.id ? [0, target.length] : projection(source, target);
          if (span) cuts.set(wall.id, [...(cuts.get(wall.id) || []), span]);
        }
      }
      for (const [id, spans] of cuts) cuts.set(id, merge(spans, sections.get(id).length));
    }
    const value = { signature, all, byId, cuts }; cache.set(plan, value); return value;
  }
  function getCuts(plan, id, suppliedWall) {
    const state = build(plan), wall = suppliedWall || state.byId.get(id); if (!wall) return [];
    const shift = Number(suppliedWall?.geometryOffsetStartCm) || 0;
    return merge((state.cuts.get(id) || []).map(([a, b]) => [a - shift, b - shift]), distance(wall.a, wall.b));
  }
  function clipIntervals(plan, id, spans, suppliedWall) {
    let result = spans.map(span => Array.isArray(span) ? [...span] : { ...span });
    for (const [a, b] of getCuts(plan, id, suppliedWall)) result = result.flatMap(span => {
      const array = Array.isArray(span), start = array ? span[0] : span.start, end = array ? span[1] : span.end;
      if (b <= start + EPS || a >= end - EPS) return [span];
      const pieces = [], make = (s, e) => array ? [s, e] : { ...span, start: s, end: e };
      if (a > start + EPS) pieces.push(make(start, Math.min(end, a)));
      if (b < end - EPS) pieces.push(make(Math.max(start, b), end));
      return pieces;
    });
    return result;
  }
  function visibleIntervals(plan, id, suppliedWall) {
    const wall = suppliedWall || build(plan).byId.get(id); return wall ? clipIntervals(plan, id, [[0, distance(wall.a, wall.b)]], suppliedWall) : [];
  }
  const hasCut = (plan, id) => getCuts(plan, id).length > 0;
  const isOffsetVisible = (plan, id, offset) => !getCuts(plan, id).some(([a, b]) => offset >= a - EPS && offset <= b + EPS);
  function openingVisibleIntervals(plan, opening) {
    return clipIntervals(plan, opening.wallId, [[opening.offset, opening.offset + opening.width]]);
  }
  const isOpeningHidden = (plan, opening) => openingVisibleIntervals(plan, opening).length === 0;
  function remove(plan, id) {
    if (!canHandle(plan, id)) throw Error('Bu öğe kaldırılabilir bir duvar değil.');
    const next = copy(plan), wall = walls(next).find(item => item.id === id);
    if (wall.roomId) {
      const room = next.rooms.find(room => room.id === wall.roomId); room.openEdges = [...new Set([...(room.openEdges || []), wall.roomEdgeIndex])].sort((a, b) => a - b);
    } else next.wallEdits = { ...(next.wallEdits || {}), removedIds: [...new Set([...(next.wallEdits?.removedIds || []), id])].sort() };
    return validate(next);
  }
  function restore(plan, id) {
    const next = copy(plan), wall = walls(next).find(item => item.id === id);
    if (!wall) throw Error('Geri getirilecek duvar bulunamadı.');
    if (wall.roomId) {
      const room = next.rooms.find(room => room.id === wall.roomId); room.openEdges = (room.openEdges || []).filter(index => index !== wall.roomEdgeIndex); if (!room.openEdges.length) delete room.openEdges;
    } else if (next.wallEdits) { next.wallEdits.removedIds = next.wallEdits.removedIds.filter(value => value !== id); if (!next.wallEdits.removedIds.length && Object.keys(next.wallEdits).length === 1) delete next.wallEdits; }
    return validate(next);
  }
  function listRemoved(plan) {
    const state = build(plan), ids = new Set(plan.wallEdits?.removedIds || []);
    for (const wall of state.all) if (wall.roomId && (plan.rooms || []).find(room => room.id === wall.roomId)?.openEdges?.includes(wall.roomEdgeIndex)) ids.add(wall.id);
    return [...ids].map(id => {
      const wall = state.byId.get(id), room = (plan.rooms || []).find(item => item.id === wall?.roomId);
      return { id, wallId: id, roomId: wall?.roomId || null, roomLabel: room?.label || null, edgeIndex: wall?.roomEdgeIndex ?? null, label: room ? `${room.code ? room.code + ' · ' : ''}${room.label} · ${wall.roomEdgeIndex + 1}. duvar` : wall?.label || 'Duvar', lengthCm: wall ? distance(wall.a, wall.b) : 0, kind: room ? 'room' : 'wall' };
    });
  }
  const api = { getCuts, visibleIntervals, clipIntervals, hasCut, canHandle, isOpeningHidden, openingVisibleIntervals, isOffsetVisible, remove, restore, listRemoved, validate };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.SOMASS_ROOM_WALL_EDIT = api;
})();
