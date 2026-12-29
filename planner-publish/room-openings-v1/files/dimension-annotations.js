/* Measurements keep a fixed screen size and reveal detail as the plan is enlarged. */
(function () {
  'use strict';
  const xml = value => String(value).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));
  const fmt = value => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(value);
  const finitePoint = p => p && Number.isFinite(p.x) && Number.isFinite(p.y);
  function aabb(x, y, width, height, radians, padding) {
    const hw = (Math.abs(Math.cos(radians)) * width + Math.abs(Math.sin(radians)) * height) / 2 + padding;
    const hh = (Math.abs(Math.sin(radians)) * width + Math.abs(Math.cos(radians)) * height) / 2 + padding;
    return { minX: x - hw, maxX: x + hw, minY: y - hh, maxY: y + hh };
  }
  function overlap(a, b) { return Math.max(0, Math.min(a.maxX, b.maxX) - Math.max(a.minX, b.minX)) * Math.max(0, Math.min(a.maxY, b.maxY) - Math.max(a.minY, b.minY)); }
  function validBox(box) { return box && ['minX', 'maxX', 'minY', 'maxY'].every(key => Number.isFinite(box[key])) && box.minX < box.maxX && box.minY < box.maxY; }
  function contains(outer, inner) { return !outer || (inner.minX >= outer.minX && inner.maxX <= outer.maxX && inner.minY >= outer.minY && inner.maxY <= outer.maxY); }
  function segmentHitsBox(a, b, box) {
    let low = 0, high = 1;
    for (const axis of ['x', 'y']) {
      const start = a[axis], delta = b[axis] - start, min = box[axis === 'x' ? 'minX' : 'minY'], max = box[axis === 'x' ? 'maxX' : 'maxY'];
      if (Math.abs(delta) < 1e-9) { if (start < min || start > max) return false; }
      else { const p = (min - start) / delta, q = (max - start) / delta; low = Math.max(low, Math.min(p, q)); high = Math.min(high, Math.max(p, q)); if (low > high) return false; }
    }
    return true;
  }
  function doorObstacles(plan, k = 1, helpers = globalThis.SOMASS_WALL_BODY) {
    const obstacles = [];
    for (const door of plan.openings || []) {
      if (globalThis.SOMASS_ROOM_WALL_EDIT?.isOpeningHidden?.(plan,door) || door.type !== 'door' || door.doorSystem === 'open-passage' || !Number.isFinite(door.width) || door.width <= 0 || !Number.isFinite(door.offset)) continue;
      let section = null;
      try { section = helpers?.wallSection?.(plan, door.wallId); } catch (_) {}
      const wall = section?.wall || (plan.walls || []).find(item => item.id === door.wallId);
      if (!finitePoint(wall?.a) || !finitePoint(wall?.b)) continue;
      const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
      if (length < .01) continue;
      const ux = (wall.b.x - wall.a.x) / length, uy = (wall.b.y - wall.a.y) / length;
      const depth = plan.spaceSettings?.wallThicknessCm || 12;
      const min = section?.minOffset ?? -depth / 2, max = section?.maxOffset ?? depth / 2;
      const sign = door.flip ? -1 : 1, swing = door.swing !== 'unconfirmed';
      const leafWidths = door.leafCount === 2 && Array.isArray(door.leafWidthsCm) && door.leafWidthsCm.length === 2 && door.leafWidthsCm.every(value => Number.isFinite(value) && value > 0) ? door.leafWidthsCm : [1, 1];
      const swingWidth = door.leafCount === 2 ? door.width * Math.max(...leafWidths) / (leafWidths[0] + leafWidths[1]) : door.width;
      const trim = Number.isFinite(door.technicalDrawing?.trimWidthCm) ? Math.max(0, door.technicalDrawing.trimWidthCm) : 6;
      const reach = swing ? swingWidth : 0;
      const minNormal = Math.min(min, sign < 0 ? min - reach : min);
      const maxNormal = Math.max(max, sign > 0 ? max + reach : max);
      const along = door.offset - (wall.geometryOffsetStartCm || 0) + door.width / 2;
      const normal = (minNormal + maxNormal) / 2;
      // Reserve the portal, casing and swing so a wall badge cannot sit inside a door.
      obstacles.push(aabb(wall.a.x + ux * along - uy * normal, wall.a.y + uy * along + ux * normal,
        door.width + trim * 2, maxNormal - minNormal + trim * 2, Math.atan2(uy, ux), 3 * k));
    }
    return obstacles;
  }
  function dimensionLayout(plan, k = 1, helpers = globalThis.SOMASS_WALL_BODY, options = {}) {
    if (!Number.isFinite(k) || k <= 0) throw Error('Ölçü gösterim ölçeği geçersiz.');
    const printing = options.printing === true, mode = printing || options.forceDetail === true ? 'detail' : options.mode || 'auto';
    const viewport = !printing && validBox(options.viewport) ? options.viewport : null;
    const walls = (plan.walls || []).filter(wall => !wall.hideDimension && finitePoint(wall.a) && finitePoint(wall.b));
    const points = walls.flatMap(wall => [wall.a, wall.b]);
    const center = points.length ? { x: points.reduce((sum, p) => sum + p.x, 0) / points.length, y: points.reduce((sum, p) => sum + p.y, 0) / points.length } : { x: 0, y: 0 };
    const obstacles = Array.isArray(options.obstacles) ? options.obstacles.filter(validBox) : [];
    obstacles.push(...doorObstacles(plan, k, helpers));
    // Reserve labels only when those details have room to be displayed at this zoom.
    for (const room of plan.rooms || []) if (finitePoint(room) && (printing || (Math.abs(room.w || 0) / k >= 120 && Math.abs(room.h || 0) / k >= 50))) obstacles.push(aabb(room.x, room.y, 120 * k, 40 * k, 0, 4 * k));
    for (const object of plan.objects || []) if (object.code && finitePoint(object) && (printing || Math.min(Math.abs(object.w || 0), Math.abs(object.h || 0)) / k >= 25)) obstacles.push(aabb(object.x, object.y, 42 * k, 22 * k, 0, 3 * k));
    if (printing) for (const column of globalThis.SOMASS_ROOMS?.structuralColumnPolygons?.(plan) || []) {
      const center=column.points.reduce((sum,p)=>({x:sum.x+p.x/column.points.length,y:sum.y+p.y/column.points.length}),{x:0,y:0});
      obstacles.push(aabb(center.x,center.y,42*k,22*k,0,3*k));
    }
    if (printing || (mode !== 'clean' && 1 / k >= .9)) for (const socket of plan.installations?.sockets || []) {
      const wall = walls.find(item => item.id === socket.wallId);
      if (!wall || !Number.isFinite(socket.offset) || globalThis.SOMASS_ROOM_WALL_EDIT?.isOffsetVisible?.(plan,socket.wallId,socket.offset)===false) continue;
      const length = Math.hypot(wall.b.x - wall.a.x, wall.b.y - wall.a.y);
      if (!length) continue;
      const x = wall.a.x + (wall.b.x - wall.a.x) * socket.offset / length, y = wall.a.y + (wall.b.y - wall.a.y) * socket.offset / length;
      obstacles.push(aabb(x, y, 48 * k, 28 * k, 0, 4 * k));
    }
    const placed = [], result = [], candidates = [];
    for (const wall of walls) {
      const index = (plan.walls || []).indexOf(wall), dx = wall.b.x - wall.a.x, dy = wall.b.y - wall.a.y, length = Math.hypot(dx, dy);
      if (length < .01) continue;
      const active = wall.id === options.selectedId;
      if (!printing && mode === 'clean' && !active) continue;
      const measured = Number.isFinite(wall.surveyCm) && wall.surveyCm > 0 ? wall.surveyCm : length;
      const label = (wall.dimensionLabel || String(index + 1)) + ' · ' + (wall.measured === false ? '≈' : '') + (wall.kind === 'passage' ? 'Geçiş ' : '') + fmt(measured) + ' cm';
      const badgeWidth = (label.length * 6.5 + 14) * k, badgeHeight = 21 * k;
      const zoom = 1 / k, minimumLengthPx = zoom < .45 ? Math.max(110, badgeWidth / k + 20) : zoom < .9 ? 85 : 40;
      if (!printing && mode === 'auto' && !active && length / k < minimumLengthPx) continue;
      const ux = dx / length, uy = dy / length, midpoint = { x: (wall.a.x + wall.b.x) / 2, y: (wall.a.y + wall.b.y) / 2 };
      if (viewport && !active && !segmentHitsBox(wall.a, wall.b, viewport)) continue;
      let section = null;
      try { if (helpers?.wallSection) section = helpers.wallSection(plan, wall.id); } catch (_) {}
      const fallback = dx * (center.y - wall.a.y) - dy * (center.x - wall.a.x) >= 0 ? -1 : 1;
      const outwardSign = section?.outwardSign === 1 || section?.outwardSign === -1 ? section.outwardSign : fallback;
      const nx = -uy * outwardSign, ny = ux * outwardSign;
      const thickness = plan.wallDisplay?.enabled === true ? Math.abs(section?.outerOffset ?? (plan.spaceSettings?.wallThicknessCm || 12)) : 0;
      let angle = Math.atan2(dy, dx), degrees = angle * 180 / Math.PI;
      if (degrees > 90 || degrees < -90) { degrees += 180; angle += Math.PI; }
      candidates.push({ wall, active, index, length, label, measured, badgeWidth, badgeHeight, ux, uy, midpoint, nx, ny, angle, degrees, base: { x: midpoint.x + nx * thickness, y: midpoint.y + ny * thickness } });
    }
    // A selected wall wins the first clear position; long overview walls follow it.
    candidates.sort((a, b) => Number(b.active) - Number(a.active) || b.length - a.length || a.index - b.index);
    for (const c of candidates) {
      const { wall, active, index, length, label, measured, badgeWidth, badgeHeight, ux, uy, midpoint, nx, ny, angle, degrees, base } = c;
      const tangentOptions = length / k < badgeWidth / k ? [0, 24, -24, 48, -48] : [0, 20, -20];
      const lanes = printing ? [18, 34, 50, 66, 82, 98, 114, 130, 146, 162] : mode === 'auto' && 1 / k < .45 ? [18, 34, 50] : [18, 34, 50, 66, 82, 98];
      let best = null;
      for (const lane of lanes) for (const tangent of tangentOptions) {
        let x = base.x + nx * lane * k + ux * tangent * k, y = base.y + ny * lane * k + uy * tangent * k;
        let bounds = aabb(x, y, badgeWidth, badgeHeight, angle, 4 * k);
        // Keep the selected measure reachable even when its preferred side meets an edge.
        if (active && viewport) {
          const moveX = bounds.minX < viewport.minX ? viewport.minX - bounds.minX : bounds.maxX > viewport.maxX ? viewport.maxX - bounds.maxX : 0;
          const moveY = bounds.minY < viewport.minY ? viewport.minY - bounds.minY : bounds.maxY > viewport.maxY ? viewport.maxY - bounds.maxY : 0;
          x += moveX; y += moveY; bounds = aabb(x, y, badgeWidth, badgeHeight, angle, 4 * k);
        }
        if (!contains(viewport, bounds)) continue;
        const leaderEnd = { x: x - nx * (badgeHeight / 2 + 2 * k), y: y - ny * (badgeHeight / 2 + 2 * k) };
        const collisions = [...obstacles, ...placed].reduce((sum, box) => sum + overlap(bounds, box), 0) / (k * k);
        const crossedLabels = placed.reduce((sum, box) => sum + Number(segmentHitsBox(base, leaderEnd, box)), 0);
        const score = collisions * 50 + crossedLabels * 20000 + lane - 18 + Math.abs(tangent) * .45;
        if (!best || score < best.score) best = { x, y, bounds, score, collisions, crossedLabels, leaderEnd, lanePx: lane, tangentPx: tangent };
      }
      // Screen space is finite: omit an obscured label until zoom or selection can reveal it.
      if (!best || (!printing && !active && (best.collisions > .001 || best.crossedLabels))) continue;
      const item = {
        wallId: wall.id, wallNumber: index + 1, label, measuredCm: measured, x: best.x, y: best.y,
        angleDeg: degrees, fontSize: 12 * k, fontScreenPx: 12, badgeWidth, badgeHeight, bounds: best.bounds,
        midpoint, outerFacePoint: base, leaderStart: base, leaderEnd: best.leaderEnd, ux, uy, nx, ny,
        lanePx: best.lanePx, tangentPx: best.tangentPx, wallLengthCm: length, selected: active
      };
      result.push(item); placed.push(item.bounds);
    }
    return result;
  }
  function renderSvg(plan, k = 1, printing = false, helpers, options = {}) {
    const color = printing ? '#526248' : '#748569', fill = printing ? '#fff' : '#f7f8f0';
    return dimensionLayout(plan, k, helpers, { ...options, printing }).map(item => {
      const id = xml(item.wallId), tick = 3 * k, itemColor = item.selected && !printing ? '#526f3c' : color, interaction = printing ? ' pointer-events="none"' : ' data-measure-wall="' + id + '" data-id="' + id + '" role="button" tabindex="0" aria-label="Duvar ' + item.wallNumber + ': ' + xml(item.label) + '. Ölçüyü düzenle."';
      return '<g class="wall-dimension-compact layout-measure-dimension" data-wall-dimension="' + id + '"' + interaction + '><path class="wall-dimension-leader" d="M' + item.leaderStart.x + ' ' + item.leaderStart.y + 'L' + item.leaderEnd.x + ' ' + item.leaderEnd.y + 'M' + (item.leaderStart.x - item.ux * tick) + ' ' + (item.leaderStart.y - item.uy * tick) + 'L' + (item.leaderStart.x + item.ux * tick) + ' ' + (item.leaderStart.y + item.uy * tick) + '" fill="none" stroke="' + itemColor + '" stroke-width="' + .75 * k + '" pointer-events="none"/><g transform="translate(' + item.x + ' ' + item.y + ') rotate(' + item.angleDeg + ')"><rect x="' + -item.badgeWidth / 2 + '" y="' + -item.badgeHeight / 2 + '" width="' + item.badgeWidth + '" height="' + item.badgeHeight + '" rx="' + 3 * k + '" fill="' + fill + '" fill-opacity=".96" stroke="' + itemColor + '" stroke-opacity="' + (item.selected ? '.65' : '.18') + '" stroke-width="' + .65 * k + '"/><text x="0" y="0" dominant-baseline="central" text-anchor="middle" font-family="Arial,sans-serif" font-size="' + item.fontSize + '" fill="' + itemColor + '" pointer-events="none">' + xml(item.label) + '</text></g></g>';
    }).join('');
  }
  const api = { dimensionLayout, renderSvg, doorObstacles };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  globalThis.SOMASS_DIMENSIONS = api;
  if (!globalThis.document) return;
  const previousScene = renderScene;
  renderScene = function (k = 1, printing = false) {
    const holder = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    holder.innerHTML = previousScene(k, printing);
    holder.querySelectorAll('g[data-wall-dimension]').forEach(group => group.remove());
    const show = printing || document.getElementById('showDims')?.checked;
    const options = globalThis.SOMASS_PLAN_VIEW?.dimensionOptions(k) || {
      selectedId: typeof selected === 'undefined' ? null : selected,
      viewport: typeof camera === 'undefined' ? null : { minX: camera.x, minY: camera.y, maxX: camera.x + width * k, maxY: camera.y + height * k }
    };
    return holder.innerHTML + (show ? renderSvg(model, k, printing, undefined, options) : '');
  };
  render();
})();
