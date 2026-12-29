/* Room fronts: reversible wall removal, one native undo step per action. */
(function (g) {
  'use strict';
  const core = () => g.SOMASS_ROOM_WALL_EDIT;
  const length = w => Math.hypot(w.b.x - w.a.x, w.b.y - w.a.y);
  const number = n => new Intl.NumberFormat('tr-TR', { maximumFractionDigits: 1 }).format(n);
  const escape = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  function describeRoomWalls(plan, roomId) {
    const room = g.SOMASS_ROOMS?.roomPolygons(plan).find(r => r.id === roomId);
    if (!room) return [];
    const cx = room.points.reduce((s, p) => s + p.x, 0) / room.points.length;
    const cy = room.points.reduce((s, p) => s + p.y, 0) / room.points.length;
    const xScale = Math.max(...room.points.map(p => Math.abs(p.x - cx)), 1);
    const yScale = Math.max(...room.points.map(p => Math.abs(p.y - cy)), 1);
    return g.SOMASS_ROOMS.roomWalls(plan).filter(w => w.roomId === roomId).map(w => {
      const dx = ((w.a.x + w.b.x) / 2 - cx) / xScale, dy = ((w.a.y + w.b.y) / 2 - cy) / yScale;
      const side = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'Sağ' : 'Sol') : (dy > 0 ? 'Alt' : 'Üst');
      const host = plan.walls.find(h => h.id === w.sharedWallId);
      const door = host && plan.openings.some(o => {
        if (o.wallId !== host.id || o.type !== 'door') return false;
        const L = length(host), ux = (host.b.x - host.a.x) / L, uy = (host.b.y - host.a.y) / L;
        const a = (w.a.x - host.a.x) * ux + (w.a.y - host.a.y) * uy;
        const b = (w.b.x - host.a.x) * ux + (w.b.y - host.a.y) * uy;
        return Math.min(a, b) < o.offset + o.width - .01 && Math.max(a, b) > o.offset + .01;
      });
      return { ...w, label: (room.code || room.label || 'Oda') + ' · ' + side + ' duvar', side,
        lengthCm: length(w), door: !!door, removed: core().visibleIntervals(plan, w.id).length === 0,
        explicit: (room.openEdges || []).includes(w.roomEdgeIndex) };
    });
  }
  const api = { describeRoomWalls };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  g.SOMASS_ROOM_WALL_UI = api;
  if (!g.document) return;
  const doc = g.document;
  const state = () => typeof model !== 'undefined' ? model : null;
  let dialog, roomSelect, drawing, wallRows, restoreRows, apply, selectionId = null, roomId = null;
  let lastKey = '';
  function changedUI() {
    lastKey = ''; refresh();
    g.SOMASS_UI_INSPECTOR?.refresh?.();
  }
  function remove(id) {
    const plan = state();
    if (!plan || !core()?.canHandle(plan, id)) return false;
    selected = id;
    deleteSelected();
    changedUI();
    return true;
  }
  function restore(id) {
    try {
      const next = validateState(core().restore(state(), id));
      commit(); model = next; selected = null; changed(); syncFields();
      toast('Duvar geri getirildi.'); changedUI(); return true;
    } catch (error) { toast(error.message || 'Duvar geri getirilemedi.'); return false; }
  }
  function choose(id) { selectionId = id; lastKey = ''; refresh(); }
  function showOnPlan() {
    if (!selectionId) return;
    dialog.close(); g.SOMASS_STUDIO_UI?.closeTools?.();
    g.SOMASS_SPACE_3D?.setView?.('2d');
    setTool('select'); selected = selectionId;
    g.SOMASS_PRECISION?.noteSelection?.('wall', selected);
    render(); renderPanels(); g.SOMASS_STUDIO_UI?.showInspector?.();
    g.SOMASS_UI_INSPECTOR?.refresh?.();
  }
  function refresh() {
    const plan = state(); if (!dialog || !dialog.open || !plan || !core()) return;
    const rooms = g.SOMASS_ROOMS.roomPolygons(plan);
    if (!rooms.some(r => r.id === roomId)) roomId = rooms[0]?.id || null;
    const walls = describeRoomWalls(plan, roomId), removed = core().listRemoved(plan);
    if (!walls.some(w => w.id === selectionId)) selectionId = walls.find(w => w.door && !w.removed)?.id || walls.find(w => !w.removed)?.id || walls[0]?.id || null;
    const key = JSON.stringify([rooms.map(r => [r.id, r.code, r.label, r.openEdges]), walls, removed, selectionId]);
    if (key === lastKey) return; lastKey = key;
    roomSelect.innerHTML = rooms.map(r => `<option value="${escape(r.id)}">${escape([r.code, r.label].filter(Boolean).join(' · ') || 'Oda')}</option>`).join('');
    roomSelect.value = roomId || '';
    const room = rooms.find(r => r.id === roomId);
    if (room) {
      const minX = Math.min(...room.points.map(p => p.x)), minY = Math.min(...room.points.map(p => p.y));
      const maxX = Math.max(...room.points.map(p => p.x)), maxY = Math.max(...room.points.map(p => p.y));
      const sx = p => 35 + (p.x - minX) / Math.max(1, maxX - minX) * 270;
      const sy = p => 30 + (p.y - minY) / Math.max(1, maxY - minY) * 170;
      drawing.innerHTML = `<polygon points="${room.points.map(p => `${sx(p)},${sy(p)}`).join(' ')}" fill="#f1f2e9"/>` + walls.map(w => `<g class="room-wall-map-edge ${w.id === selectionId ? 'is-selected' : ''} ${w.removed ? 'is-removed' : ''}" data-room-wall-select="${escape(w.id)}"><title>${escape(w.label)} · ${number(w.lengthCm)} cm${w.door ? ' · Kapı var' : ''}${w.removed ? ' · Açık' : ''}</title><line x1="${sx(w.a)}" y1="${sy(w.a)}" x2="${sx(w.b)}" y2="${sy(w.b)}"/><line class="room-wall-map-hit" x1="${sx(w.a)}" y1="${sy(w.a)}" x2="${sx(w.b)}" y2="${sy(w.b)}"/><text x="${(sx(w.a) + sx(w.b)) / 2}" y="${(sy(w.a) + sy(w.b)) / 2 - 9}" text-anchor="middle">${w.roomEdgeIndex + 1}</text></g>`).join('');
    } else drawing.replaceChildren();
    wallRows.innerHTML = walls.map(w => `<button type="button" class="room-wall-row ${w.id === selectionId ? 'is-selected' : ''}" data-room-wall-select="${escape(w.id)}" aria-pressed="${w.id === selectionId}"><span class="room-wall-number">${w.roomEdgeIndex + 1}</span><span><strong>${escape(w.side)} duvar</strong><small>${number(w.lengthCm)} cm${w.door ? ' · Kapı var' : ''}</small></span><span class="room-wall-state">${w.removed ? 'Açık' : 'Kapalı'}</span></button>`).join('') || '<p>Bu planda kayıtlı oda yok.</p>';
    const choice = walls.find(w => w.id === selectionId);
    apply.disabled = !choice || choice.removed || !core().canHandle(plan, choice.id);
    doc.getElementById('roomWallShow').disabled = !choice || choice.removed;
    doc.getElementById('roomWallChoice').textContent = choice ? choice.label + ' · ' + number(choice.lengthCm) + ' cm' : 'Bir duvar seç';
    restoreRows.innerHTML = removed.length ? removed.map(w => `<div class="room-wall-restore-row"><span>${escape(w.label || w.roomLabel || 'Duvar')}<small>${number(w.lengthCm)} cm</small></span><button type="button" data-room-wall-restore="${escape(w.id)}">Geri getir</button></div>`).join('') : '<p class="room-wall-note">Henüz duvar kaldırılmadı.</p>';
    doc.getElementById('roomWallRemovedCount').textContent = String(removed.length);
  }
  function open() {
    g.SOMASS_STUDIO_UI?.closeTools?.();
    if (!dialog.open) dialog.showModal();
    lastKey = ''; refresh(); roomSelect.focus();
  }
  function mount() {
    if (!core() || doc.getElementById('roomWallDialog')) return;
    const host = doc.querySelector('.studio-tool-group[data-group="structure"] > div') || doc.querySelector('.easy-actions');
    if (!host) return;
    const button = doc.createElement('button'); button.type = 'button'; button.id = 'openRoomWalls';
    button.textContent = 'Oda önlerini aç'; button.addEventListener('click', open); host.prepend(button);
    dialog = doc.createElement('dialog'); dialog.id = 'roomWallDialog'; dialog.setAttribute('aria-labelledby', 'roomWallTitle');
    dialog.innerHTML = `<header><div><h2 id="roomWallTitle">Oda önlerini aç</h2><p>Odayı ve kaldıracağın duvarı seç.</p></div><button type="button" id="roomWallClose" aria-label="Kapat">×</button></header><div class="room-wall-body"><label for="roomWallRoom">Oda</label><select id="roomWallRoom"></select><svg id="roomWallMap" viewBox="0 0 340 230" role="img" aria-label="Seçili odanın üstten planı. Duvar numaraları aşağıdaki listeyle eşleşir."></svg><div id="roomWallRows" class="room-wall-rows" aria-label="Oda duvarları"></div><div class="room-wall-choice"><strong id="roomWallChoice"></strong><div><button type="button" id="roomWallShow">Planda göster</button><button type="button" id="roomWallApply">Seçili duvarı kaldır</button></div></div><p class="room-wall-note">Duvarla birlikte üzerindeki kapı ve kaplamalar da görünümden kalkar. Geri getirdiğinde hepsi korunur. İşlemi “Geri al” ile de geri alabilirsin.</p><details><summary>Kaldırılan duvarlar (<span id="roomWallRemovedCount">0</span>)</summary><div id="roomWallRestore"></div></details></div>`;
    doc.body.append(dialog);
    roomSelect = doc.getElementById('roomWallRoom'); drawing = doc.getElementById('roomWallMap');
    wallRows = doc.getElementById('roomWallRows'); restoreRows = doc.getElementById('roomWallRestore'); apply = doc.getElementById('roomWallApply');
    doc.getElementById('roomWallClose').onclick = () => dialog.close();
    roomSelect.onchange = () => { roomId = roomSelect.value; selectionId = null; lastKey = ''; refresh(); };
    doc.getElementById('roomWallShow').onclick = showOnPlan;
    apply.onclick = () => { if (selectionId) remove(selectionId); };
    dialog.addEventListener('click', e => {
      const chooseButton = e.target.closest('[data-room-wall-select]');
      const restoreButton = e.target.closest('[data-room-wall-restore]');
      if (chooseButton) choose(chooseButton.dataset.roomWallSelect);
      if (restoreButton) restore(restoreButton.dataset.roomWallRestore);
    });
    const previousPanels = renderPanels;
    renderPanels = function () { const result = previousPanels.apply(this, arguments); refresh(); return result; };
  }
  g.SOMASS_ROOM_WALL_UI = { ...api, open, remove, restore, refresh };
  if (doc.readyState === 'loading') doc.addEventListener('DOMContentLoaded', mount, { once: true }); else mount();
})(typeof globalThis !== 'undefined' ? globalThis : this);
